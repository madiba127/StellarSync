import { EventEmitter } from 'node:events';
import path from 'node:path';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import type { LinkState, TelemetryFrame } from '../shared/frame';

export const DEFAULT_PORT = 2942;

/** Options that make proto-loader return frames in the shape described in src/shared/frame.ts. */
export const LOADER_OPTIONS: protoLoader.Options = {
  keepCase: true,
  longs: Number,
  enums: String,
  defaults: true,
  oneofs: true,
};

export function loadTelemetryPackage(protoDir: string): grpc.GrpcObject {
  const def = protoLoader.loadSync(path.join(protoDir, 'sc/game/telemetry/v1/api.proto'), {
    ...LOADER_OPTIONS,
    includeDirs: [protoDir],
  });
  return grpc.loadPackageDefinition(def);
}

export function serviceCtor(pkg: grpc.GrpcObject): grpc.ServiceClientConstructor {
  const sc = pkg.sc as grpc.GrpcObject;
  const game = sc.game as grpc.GrpcObject;
  const telemetry = game.telemetry as grpc.GrpcObject;
  const v1 = telemetry.v1 as grpc.GrpcObject;
  return v1.GameTelemetryService as grpc.ServiceClientConstructor;
}

export interface ConnectOptions {
  host: string;
  port: number;
  passphrase: string;
}

export interface TriggerResult { status: string; message: string }

type ActorContract = NonNullable<NonNullable<NonNullable<TelemetryFrame['actor']>['state']>['tracked_contract']>;

/**
 * The game sends a tracked contract's details once per revision and only the revision after that. This puts the last
 * details received back on every frame, until nothing is tracked. While a new revision's details are on their way, the old ones stay.
 */
export class ContractLatch {
  private details: ActorContract['details'] = null;

  absorb(f: TelemetryFrame): void {
    const c = f.actor?.state?.tracked_contract;
    if (!c?.revision) this.details = null;
    else if (c.details) this.details = c.details;
    else c.details = this.details;
  }
}

/**
 * Keeps one TelemetryStream open to the game and reconnects when it drops.
 * Events: 'frame' (TelemetryFrame), 'link' (LinkState).
 */
export class TelemetryClient extends EventEmitter {
  private client: grpc.Client | null = null;
  private call: grpc.ClientReadableStream<TelemetryFrame> | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private retryDelay = 1000;
  private stopped = true;
  private opts: ConnectOptions | null = null;
  private frameTimes: number[] = [];
  private link: LinkState = { status: 'disconnected' };
  private readonly Ctor: grpc.ServiceClientConstructor;

  constructor(protoDir: string) {
    super();
    this.Ctor = serviceCtor(loadTelemetryPackage(protoDir));
  }

  get state(): LinkState {
    return this.link;
  }

  start(opts: ConnectOptions): void {
    this.stop();
    this.opts = opts;
    this.stopped = false;
    this.retryDelay = 1000;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.call?.cancel();
    this.call = null;
    this.client?.close();
    this.client = null;
    this.setLink({ status: 'disconnected' });
  }

  private metadata(): grpc.Metadata {
    const md = new grpc.Metadata();
    // "Bearer " is case-sensitive, per the API's service comment.
    md.set('authorization', `Bearer ${this.opts?.passphrase ?? ''}`);
    return md;
  }

  private ensureClient(): grpc.Client {
    if (!this.client && this.opts) {
      this.client = new this.Ctor(`${this.opts.host}:${this.opts.port}`, grpc.credentials.createInsecure());
    }
    return this.client!;
  }

  private open(): void {
    if (this.stopped || !this.opts) return;
    this.setLink({ status: 'connecting' });
    const client = this.ensureClient() as unknown as {
      TelemetryStream(req: object, md: grpc.Metadata): grpc.ClientReadableStream<TelemetryFrame>;
    };
    const call = client.TelemetryStream({}, this.metadata());
    this.call = call;
    const contract = new ContractLatch();
    let gotFrame = false;
    call.on('data', (frame: TelemetryFrame) => {
      if (!gotFrame) {
        gotFrame = true;
        this.retryDelay = 1000;
      }
      const now = Date.now();
      this.frameTimes.push(now);
      while (this.frameTimes.length && now - this.frameTimes[0] > 2000) this.frameTimes.shift();
      const rate = this.frameTimes.length / 2;
      if (this.link.status !== 'connected' || Math.abs((this.link.rate ?? 0) - rate) >= 1) {
        this.setLink({ status: 'connected', rate });
      }
      contract.absorb(frame);
      this.emit('frame', frame);
    });
    call.on('error', (err: grpc.ServiceError) => {
      if (this.call !== call) return;
      this.call = null;
      if (err.code === grpc.status.CANCELLED && this.stopped) return;
      this.setLink(describeError(err));
      this.scheduleRetry(err.code === grpc.status.UNAUTHENTICATED ? 5000 : undefined);
    });
    call.on('end', () => {
      if (this.call !== call) return;
      this.call = null;
      this.setLink({ status: 'unavailable', message: 'The game closed the stream.' });
      this.scheduleRetry();
    });
  }

  private scheduleRetry(min?: number): void {
    if (this.stopped) return;
    const delay = Math.max(min ?? 0, this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 5000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, delay);
  }

  private setLink(next: LinkState): void {
    this.link = next;
    this.emit('link', next);
  }

  listActions(): Promise<{ action_name: string; category: string; holdable: boolean }[]> {
    return new Promise((resolve, reject) => {
      const client = this.ensureClient() as unknown as {
        ListTriggerableActions(req: object, md: grpc.Metadata, cb: (e: grpc.ServiceError | null, r: { actions: never[] }) => void): void;
      };
      client.ListTriggerableActions({}, this.metadata(), (e, r) => (e ? reject(e) : resolve(r.actions)));
    });
  }

  trigger(action_name: string, hold_ms?: number): Promise<TriggerResult> {
    return new Promise((resolve, reject) => {
      const client = this.ensureClient() as unknown as {
        TriggerGameAction(req: object, md: grpc.Metadata, cb: (e: grpc.ServiceError | null, r: TriggerResult) => void): void;
      };
      const req = hold_ms ? { action_name, hold_ms } : { action_name };
      client.TriggerGameAction(req, this.metadata(), (e, r) => (e ? reject(e) : resolve(r)));
    });
  }
}

export function describeError(err: grpc.ServiceError): LinkState {
  switch (err.code) {
    case grpc.status.UNAUTHENTICATED:
      return { status: 'unauthenticated', message: 'Wrong or missing passphrase. Copy it from the game: Options > Comms, FOIP, VR & Head Tracking > Game Telemetry.' };
    case grpc.status.RESOURCE_EXHAUSTED:
      return { status: 'unauthenticated', message: 'Too many wrong passphrases. Waiting before trying again.' };
    case grpc.status.UNAVAILABLE:
      return { status: 'unavailable', message: 'Game not reachable. Is Star Citizen running with Game Telemetry turned on?' };
    default:
      return { status: 'error', message: err.details || err.message };
  }
}
