import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { CONTROL_FILE, type ControlCommand, type ControlFile, type ControlMessage, type ControlState } from '../../src/shared/control';

/** Where the StellarSync app says how to reach it. */
export const controlFile = () => path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'StellarSync', CONTROL_FILE);

/**
 * Keeps a connection to the StellarSync app, reconnecting whenever the app is started or restarted.
 * Emits 'change' when the state changes or the connection comes or goes, and 'problem' with a message.
 */
export class AppLink extends EventEmitter<{ change: []; problem: [string] }> {
  /** null while the app is not running */
  state: ControlState | null = null;
  private ws: WebSocket | null = null;
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(private file = controlFile(), private retryMs = 2000) { super(); }

  start(): void {
    let info: ControlFile;
    try { info = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return this.retry(); }
    if (!Number.isInteger(info?.port) || typeof info.token !== 'string') return this.retry();
    const ws = new WebSocket(`ws://127.0.0.1:${info.port}`, { headers: { authorization: `Bearer ${info.token}` }, handshakeTimeout: 3000 });
    this.ws = ws;
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString()) as ControlMessage;
      if (m.type === 'error') { this.emit('problem', m.message); return; }
      const { type: _type, ...state } = m;
      this.state = state;
      this.emit('change');
    });
    ws.on('error', () => { /* 'close' follows, which retries */ });
    ws.on('close', () => {
      this.ws = null;
      if (this.state) { this.state = null; this.emit('change'); }
      this.retry();
    });
  }

  /** Returns false when the app is not running. */
  send(c: ControlCommand): boolean {
    if (!this.state || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(c));
    return true;
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.ws?.terminate();
  }

  private retry(): void {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.start(), this.retryMs);
  }
}
