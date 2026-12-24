import * as grpc from '@grpc/grpc-js';
import { loadTelemetryPackage, serviceCtor } from '../main/telemetry';
import { FAKE_ACTIONS, buildFrame, initialState } from './scenario';
import fallbackActions from '../shared/actions-fallback.json';

export interface FakeGameOptions {
  protoDir: string;
  host?: string;
  port?: number;
  passphrase?: string;
  intervalMs?: number;
}

export interface FakeGame {
  port: number;
  stop(): Promise<void>;
}

/** A stand-in for the game's telemetry service, for demos and tests. Speaks the real protocol. */
export async function startFakeGame(o: FakeGameOptions): Promise<FakeGame> {
  const pkg = loadTelemetryPackage(o.protoDir);
  const Svc = serviceCtor(pkg);
  const passphrase = o.passphrase ?? 'demo';
  const intervalMs = o.intervalMs ?? 50;
  const state = initialState();
  const t0 = Date.now();
  let seq = 0;
  const lastTrigger = new Map<string, number>();

  const authorised = (md: grpc.Metadata) => md.get('authorization')[0] === `Bearer ${passphrase}`;
  const unauth = { code: grpc.status.UNAUTHENTICATED, details: 'bad passphrase' };

  const server = new grpc.Server();
  server.addService(Svc.service, {
    TelemetryStream(call: grpc.ServerWritableStream<object, object>) {
      if (!authorised(call.metadata)) {
        call.emit('error', unauth);
        return;
      }
      let sentRevision = 0;
      const timer = setInterval(() => {
        const t = (Date.now() - t0) / 1000;
        const f = buildFrame(t, ++seq, state);
        // like the game: contract details go to each client once per revision
        const contract = f.actor?.state?.tracked_contract;
        if (contract?.revision === sentRevision) contract.details = null;
        else if (contract) sentRevision = contract.revision;
        call.write(f);
      }, intervalMs);
      const end = () => clearInterval(timer);
      call.on('cancelled', end);
      call.on('close', end);
      call.on('error', end);
    },
    TriggerGameAction(call: grpc.ServerUnaryCall<{ action_name: string }, object>, cb: grpc.sendUnaryData<object>) {
      if (!authorised(call.metadata)) return cb(unauth as grpc.ServiceError);
      const name = call.request.action_name;
      const fn = FAKE_ACTIONS[name];
      const known = fn || (fallbackActions as { name: string }[]).some((a) => a.name === name);
      if (!known) return cb(null, { status: 'TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION', message: name });
      const now = Date.now();
      if (now - (lastTrigger.get(name) ?? 0) < 250) return cb(null, { status: 'TRIGGER_GAME_ACTION_STATUS_RATE_LIMITED', message: '' });
      lastTrigger.set(name, now);
      fn?.(state);
      cb(null, { status: 'TRIGGER_GAME_ACTION_STATUS_OK', message: '' });
    },
    ListTriggerableActions(call: grpc.ServerUnaryCall<object, object>, cb: grpc.sendUnaryData<object>) {
      if (!authorised(call.metadata)) return cb(unauth as grpc.ServiceError);
      cb(null, {
        actions: (fallbackActions as { name: string; category: string; hold_to_confirm: boolean }[]).map((a) => ({
          action_name: a.name, category: a.category, holdable: a.name === 'v_invoke_ping',
        })),
      });
    },
  });

  const port = await new Promise<number>((resolve, reject) =>
    server.bindAsync(`${o.host ?? '127.0.0.1'}:${o.port ?? 0}`, grpc.ServerCredentials.createInsecure(), (e, p) => (e ? reject(e) : resolve(p))),
  );
  return {
    port,
    stop: () => new Promise<void>((resolve) => server.tryShutdown(() => resolve())),
  };
}
