import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { SYNC_OFF, SyncLink } from '../src/main/synclink';
import { FakeSync } from '../src/mock/fake-sync';
import { renderBlock, THEMES } from '../src/renderer/render';
import type { ThemeName } from '../src/shared/layout';
import { BLOCKS } from '../src/shared/blocks';
import { planModel, sessionModel, syncTap, type SyncState } from '../src/shared/sync';

const state = (): SyncState => structuredClone(new FakeSync().state);
const acts = (m: ReturnType<typeof planModel>) => [...m.sync!.rows ?? [], ...m.sync!.buttons].map((x) => x.act);

describe('the rank plan block', () => {
  it('shows the plan with a +1 run for each mission', () => {
    const m = planModel(state(), undefined, 5);
    expect(m.sync).toMatchObject({ title: 'Mercenary Guild: Sr. Contractor', sub: 'Now Jr. Contractor', value: '1,100 / 2,600' });
    expect(acts(m)).toEqual(['sync:run:demo-1', 'sync:run:demo-2', 'sync:run:demo-3', 'sync:view:swap', 'sync:view:rank', 'sync:undo']);
    expect(syncTap('sync:run:demo-1')).toEqual({ command: { type: 'run', ref: 'demo-1' } });
  });
  it('swaps plans and marks ranks, then goes back to the plan', () => {
    expect(planModel(state(), { view: 'swap' }, 5).sync!.rows!.map((r) => [r.act, r.on])).toEqual([['sync:plan:1', true], ['sync:plan:2', false]]);
    expect(syncTap('sync:plan:2')).toEqual({ ui: { view: 'plan' }, command: { type: 'plan', id: 2 } });
    const ranks = planModel(state(), { view: 'rank' }, 5).sync!.rows!;
    expect(ranks.map((r) => r.act)).toEqual([undefined, undefined, 'sync:rank:1:1550', 'sync:rank:1:2600', 'sync:rank:1:5050']);
    expect(syncTap('sync:rank:1:1550')).toEqual({ ui: { view: 'plan' }, command: { type: 'rank', faction: 1, rep: 1550 } });
  });
  it('opens the ranks at the one to reach next, and pages through the rest', () => {
    const at = (page?: number) => planModel(state(), { view: 'rank', page }, 2).sync!;
    expect(at().rows!.map((r) => r.title)).toEqual(['Contractor', 'Sr. Contractor']);
    expect(at().pages).toEqual({ at: 2, of: 3, prev: 'sync:view:rank:0', next: 'sync:view:rank:2' });
    expect(at(99).rows!.map((r) => r.title)).toEqual(['Head Contractor']);
    expect(syncTap('sync:view:rank:2')).toEqual({ ui: { view: 'rank', page: 2 } });
  });
  it('has no buttons that add when the app does not take them', () => {
    const s = { ...state(), canAdd: false, canUndo: false };
    expect(planModel(s, undefined, 5).sync!.rows!.every((r) => !r.act)).toBe(true);
    expect(planModel(s, undefined, 5).sync!.buttons.filter((b) => !b.off).map((b) => b.label)).toEqual(['Swap plan']);
    expect(planModel(s, { view: 'rank' }, 5).sync!.rows!.every((r) => !r.act)).toBe(true);
  });
  it('says so when the app is not running or has no plan', () => {
    expect(planModel(null, undefined, 5).sync!.message).toMatch(/not running/);
    expect(sessionModel(null, false).tag).toBe('NOT LINKED');
    expect(planModel({ ...state(), plan: null, problem: 'Add your key.' }, undefined, 5).sync!.message).toBe('Add your key.');
  });
  it('leaves other taps alone', () => {
    for (const act of ['v_lights', 'log:tab:all', 'sync:view:other', 'sync:send']) expect(syncTap(act)).toBeNull();
  });
});

it('draws in every theme and size, with text from outside escaped', () => {
  const s = state();
  s.plan!.missions[0].title = '<img src=x>';
  for (const theme of Object.keys(THEMES) as ThemeName[]) {
    for (const def of BLOCKS.filter((b) => b.id === 'rank_plan' || b.id === 'sync_session')) {
      for (const view of def.views) {
        const html = renderBlock(view.render({}, { link: { status: 'connected' }, now: 0, trace: () => '', events: [], sync: s }, {}), theme, view.w, view.h, { uid: 'a' });
        expect(html).toContain(`t-${theme}`);
        expect(html).toContain('data-act="sync:');
        expect(html).not.toContain('<img');
        expect(html).not.toContain('undefined');
      }
    }
  }
});

describe('the link', () => {
  let link: SyncLink | undefined, wss: WebSocketServer | undefined;
  afterEach(() => { link?.stop(); for (const c of wss?.clients ?? []) c.terminate(); wss?.close(); });
  const until = async (ok: () => boolean) => { for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); expect(ok()).toBe(true); };

  it('finds the app when it starts, passes commands on, and notices when it goes', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sync-link-')), 'link.json');
    link = new SyncLink(file, 20);
    link.start();
    expect(await link.run({ type: 'undo' })).toBe(SYNC_OFF);
    const got: unknown[] = [];
    const server = wss = new WebSocketServer({ host: '127.0.0.1', port: 0, verifyClient: ({ req }: { req: import('node:http').IncomingMessage }) => req.headers.authorization === 'Bearer abc' && !req.headers.origin });
    server.on('connection', (ws) => {
      ws.send(JSON.stringify({ type: 'state', ...state() }));
      ws.on('message', (d) => { const c = JSON.parse(d.toString()); got.push(c); if (c.type === 'undo') ws.send(JSON.stringify({ type: 'error', message: 'There is nothing to undo.' })); });
    });
    await new Promise((r) => server.once('listening', r));
    fs.writeFileSync(file, JSON.stringify({ port: (server.address() as import('node:net').AddressInfo).port, token: 'abc' }));
    await until(() => !!link!.state);
    expect(link.state!.plan!.id).toBe(1);
    expect(await link.run({ type: 'undo' })).toBe('There is nothing to undo.');
    expect(await link.run({ type: 'run', ref: 'demo-1' })).toBeNull();
    expect(got).toEqual([{ type: 'undo' }, { type: 'run', ref: 'demo-1' }]);
    for (const c of server.clients) c.terminate();
    await until(() => link!.state === null);
  });
});
