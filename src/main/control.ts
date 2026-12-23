import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { parseCommand, type ControlCommand, type ControlFile, type ControlMessage, type ControlState } from '../shared/control';

export interface ControlServer {
  port: number;
  /** send the current state to every client */
  push(): void;
  stop(): void;
}

/**
 * Lets other programs of this user (the Stream Deck plugin) switch the HUD. It listens on 127.0.0.1 only, on a
 * free port, and writes the port and a new random token to a file in the app data folder. Clients must send the
 * token, and web pages are refused: browsers always send an Origin header, the plugin never does.
 */
export async function startControlServer(o: {
  file: string;
  state: () => ControlState;
  /** runs a command; returns a message when it could not be done */
  run: (c: ControlCommand) => string | null;
}): Promise<ControlServer> {
  const token = crypto.randomBytes(24).toString('hex');
  const want = Buffer.from(`Bearer ${token}`);
  const allowed = (origin: string | undefined, auth: string | undefined) => {
    const got = Buffer.from(auth ?? '');
    return !origin && got.length === want.length && crypto.timingSafeEqual(got, want);
  };
  const wss = new WebSocketServer({
    host: '127.0.0.1', port: 0, maxPayload: 4096,
    verifyClient: ({ req }: { req: import('node:http').IncomingMessage }) => allowed(req.headers.origin, req.headers.authorization),
  });
  await new Promise<void>((resolve, reject) => { wss.once('listening', resolve); wss.once('error', reject); });
  wss.on('error', (e) => console.error('control link:', e.message));

  const message = (m: ControlMessage) => JSON.stringify(m);
  const state = () => message({ type: 'state', ...o.state() });
  wss.on('connection', (ws) => {
    ws.on('error', () => ws.terminate());
    ws.on('message', (data) => {
      const cmd = parseCommand(data.toString());
      const problem = cmd ? o.run(cmd) : 'Unknown command.';
      if (problem) ws.send(message({ type: 'error', message: problem }));
    });
    ws.send(state());
  });

  const { port } = wss.address() as AddressInfo;
  const info: ControlFile = { port, token };
  fs.mkdirSync(path.dirname(o.file), { recursive: true });
  // write then rename, so a client never reads half a file
  fs.writeFileSync(`${o.file}.tmp`, JSON.stringify(info), { mode: 0o600 });
  fs.renameSync(`${o.file}.tmp`, o.file);

  return {
    port,
    push: () => {
      const s = state();
      for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.send(s);
    },
    stop: () => {
      // leave the file alone if another copy of the app has written its own since
      try { if (JSON.parse(fs.readFileSync(o.file, 'utf8')).token === token) fs.unlinkSync(o.file); } catch { /* already gone */ }
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}
