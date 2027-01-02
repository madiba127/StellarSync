import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import WebSocket from 'ws';
import type { SyncCommand, SyncState } from '../shared/sync';

/** An answer to a command comes at once when it was refused; nothing in this time means it was done. */
const ANSWER_MS = 400;
export const SYNC_OFF = 'TalonScale Sync is not running.';

/** Anything that speaks for TalonScale Sync: the real link, or the demo's stand-in. Event: 'change'. */
export interface SyncSource extends EventEmitter {
  state: SyncState | null;
  run(c: SyncCommand): Promise<string | null>;
  stop(): void;
}

/**
 * Follows the TalonScale Sync app on this PC. That app writes where it listens, and a token that is new each time it
 * starts, to a file in its own data folder. While it isn't there this only looks for that file now and then.
 */
export class SyncLink extends EventEmitter implements SyncSource {
  state: SyncState | null = null;
  private ws: WebSocket | null = null;
  private timer: NodeJS.Timeout | undefined;
  private refused: ((message: string) => void) | null = null;
  private active = false;

  constructor(private file: string, private everyMs = 3000) { super(); }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.look();
  }

  stop(): void {
    this.active = false;
    clearTimeout(this.timer);
    this.ws?.terminate();
    this.ws = null;
    this.set(null);
  }

  private set(s: SyncState | null): void {
    if (s === null && this.state === null) return;
    this.state = s;
    this.emit('change');
  }

  private again(): void {
    clearTimeout(this.timer);
    if (this.active) this.timer = setTimeout(() => this.look(), this.everyMs);
  }

  private look(): void {
    let port: number, token: string;
    try { ({ port, token } = JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { return this.again(); }
    if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof token !== 'string' || !/^\w+$/.test(token)) return this.again();
    const ws = this.ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { authorization: `Bearer ${token}` }, maxPayload: 1 << 20, handshakeTimeout: 3000 });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.set(null);
      this.again();
    });
    ws.on('message', (data) => {
      if (this.ws !== ws) return;
      let m: { type: string; message?: string } & Partial<SyncState>;
      try { m = JSON.parse(data.toString()); } catch { return; }
      if (m.type === 'error') this.refused?.(String(m.message));
      else if (m.type === 'state' && Array.isArray(m.plans)) { const { type: _t, ...s } = m; this.set(s as unknown as SyncState); }
    });
  }

  run(c: SyncCommand): Promise<string | null> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.resolve(SYNC_OFF);
    return new Promise((resolve) => {
      const done = (problem: string | null) => { clearTimeout(wait); if (this.refused === refused) this.refused = null; resolve(problem); };
      const refused = (message: string) => done(message);
      const wait = setTimeout(() => done(null), ANSWER_MS);
      this.refused = refused;
      ws.send(JSON.stringify(c));
    });
  }
}
