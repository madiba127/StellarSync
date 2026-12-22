import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { startControlServer, type ControlServer } from '../src/main/control';
import type { ControlCommand, ControlFile, ControlState } from '../src/shared/control';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stellarsync-'));
const file = path.join(tmp, 'StellarSync', 'control.json');
const state: ControlState = { hudVisible: true, page: 'a', pages: [{ id: 'a', name: 'Flight' }, { id: 'b', name: 'On foot' }], autoPages: true };
const ran: ControlCommand[] = [];
const start = () => startControlServer({
  file, state: () => state,
  run: (c) => { ran.push(c); if (c.type === 'page') { state.page = c.id; server.push(); } return null; },
});
let server: ControlServer;
beforeAll(async () => { server = await start(); });
afterAll(() => { server.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

describe('control link', () => {
  const open = (headers: Record<string, string>) => new Promise<string>((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}`, { headers });
    ws.on('message', (d) => { resolve(d.toString()); ws.close(); });
    ws.on('error', (e) => resolve(e.message));
  });
  it('lets in only clients with the token, and never web pages', async () => {
    const { token } = JSON.parse(fs.readFileSync(file, 'utf8')) as ControlFile;
    expect(JSON.parse(await open({ authorization: `Bearer ${token}` }))).toMatchObject({ type: 'state', page: 'a' });
    expect(await open({})).toContain('401');
    expect(await open({ authorization: 'Bearer nope' })).toContain('401');
    expect(await open({ authorization: `Bearer ${token}`, origin: 'https://example.com' })).toContain('401');
  });
});

/** Runs the real built plugin against a stand-in for the Stream Deck app. */
describe('Stream Deck plugin', () => {
  const id = 'io.github.madiba127.stellarsync';
  const plugin = path.resolve(__dirname, `../streamdeck/${id}.sdPlugin`);
  const sent: { event: string; context?: string; payload?: Record<string, unknown> }[] = [];
  const settings: Record<string, object> = { pageKey: { page: 'b', name: 'On foot' } };
  let deck: WebSocketServer, sock: WebSocket, proc: ChildProcess;
  const last = (event: string, context: string) => sent.filter((m) => m.event === event && m.context === context).at(-1)?.payload;
  const msg = (event: string, action: string, context: string, extra = {}) => sock.send(JSON.stringify({
    event, action: `${id}.${action}`, context, device: 'dev',
    payload: { controller: 'Keypad', coordinates: { column: 0, row: 0 }, isInMultiAction: false, settings: settings[context] ?? {}, resources: {}, state: 0, ...extra },
  }));

  beforeAll(async () => {
    execFileSync('node', ['streamdeck/build.mjs'], { cwd: path.resolve(__dirname, '..') });
    deck = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise((r) => deck.once('listening', r));
    const connected = new Promise<void>((resolve) => deck.once('connection', (ws) => {
      sock = ws;
      ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        sent.push(m);
        if (m.event === 'getSettings') ws.send(JSON.stringify({ event: 'didReceiveSettings', action: m.action, context: m.context, device: 'dev', id: m.id, payload: { controller: 'Keypad', settings: settings[m.context] ?? {}, isInMultiAction: false, coordinates: { column: 0, row: 0 }, resources: {} } }));
        if (m.event === 'registerPlugin') resolve();
      });
    }));
    const info = { application: { font: '', language: 'en', platform: 'windows', platformVersion: '11', version: '7.1.0.0' }, colors: {}, devicePixelRatio: 1, devices: [{ id: 'dev', name: 'Deck', size: { columns: 5, rows: 3 }, type: 0 }], plugin: { uuid: id, version: '0.2.0.0' } };
    proc = spawn('node', ['bin/plugin.js', '-port', String((deck.address() as { port: number }).port), '-pluginUUID', 'x', '-registerEvent', 'registerPlugin', '-info', JSON.stringify(info)], { cwd: plugin, env: { ...process.env, APPDATA: tmp }, stdio: 'inherit' });
    await connected;
  }, 20000);
  afterAll(() => { proc?.kill(); deck?.close(); });

  it('shows page names and which page is on the HUD', async () => {
    msg('willAppear', 'page', 'pageKey');
    msg('willAppear', 'hud', 'hudKey');
    await vi.waitFor(() => {
      expect(last('setTitle', 'pageKey')).toMatchObject({ title: 'On foot' });
      expect(last('setState', 'pageKey')).toEqual({ state: 0 });
      expect(last('setState', 'hudKey')).toEqual({ state: 1 });
    }, 5000);
  });
  it('sends each key press to the app, and lights the page key', async () => {
    for (const a of ['next', 'prev', 'auto']) msg('willAppear', a, `${a}Key`);
    ran.length = 0;
    msg('keyDown', 'hud', 'hudKey');
    msg('keyDown', 'next', 'nextKey');
    msg('keyDown', 'prev', 'prevKey');
    msg('keyDown', 'auto', 'autoKey');
    msg('keyDown', 'page', 'pageKey');
    await vi.waitFor(() => expect(ran).toHaveLength(5), 5000);
    expect(ran).toEqual(expect.arrayContaining([{ type: 'hud' }, { type: 'step', by: 1 }, { type: 'step', by: -1 }, { type: 'auto' }, { type: 'page', id: 'b' }]));
    await vi.waitFor(() => expect(last('setState', 'pageKey')).toEqual({ state: 1 }), 5000);
  });
  it('says Offline when the app closes and comes back when it starts again', async () => {
    server.stop();
    await vi.waitFor(() => expect(last('setTitle', 'hudKey')).toMatchObject({ title: 'Offline' }), 5000);
    msg('keyDown', 'hud', 'hudKey');
    await vi.waitFor(() => expect(sent.some((m) => m.event === 'showAlert' && m.context === 'hudKey')).toBe(true), 5000);
    server = await start();
    await vi.waitFor(() => expect(last('setTitle', 'hudKey')?.title).toBeUndefined(), 8000);
  }, 20000);
});
