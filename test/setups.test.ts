import { describe, expect, it } from 'vitest';
import type { DisplayInfo } from '../src/shared/bridge';
import { starterLayouts, type Layout } from '../src/shared/layout';
import { DEFAULT_SETTINGS, type Settings } from '../src/shared/settings';
import { KNOWN_SCREENS, addSetup, deleteSetup, displayFor, ensureSetup, exportSetup, fitPages, importSetup, newSetup, readSetup, switchSetup, type SetupFile } from '../src/shared/setups';

const main: DisplayInfo = { id: 1, label: 'Main', width: 1920, height: 1080, primary: true };
const edgeDisplay: DisplayInfo = { id: 2, label: 'XENEON EDGE', width: 2561, height: 720, primary: false };
const edge = KNOWN_SCREENS[0];

const settings = (layouts: Layout[] = [], displays = [main], more: Partial<Settings> = {}): Settings => {
  const s = { ...DEFAULT_SETTINGS, layouts, activeLayout: '', ...more } as Settings;
  ensureSetup(s, displays);
  if (!s.activeLayout) s.activeLayout = s.layouts[0].id;
  return s;
};
const withEdge = () => { const s = settings(); return addSetup(s, newSetup(s, 'Edge', edge, null, 'ready').setup); };
const read = (raw: unknown): SetupFile => {
  const r = readSetup(JSON.stringify(raw));
  if ('error' in r) throw new Error(r.error);
  return r.file;
};

describe('which display a setup goes on', () => {
  it('takes the picked display, then one of the same size', () => {
    expect(displayFor([main, edgeDisplay], 1, edge)).toBe(main);
    expect(displayFor([main, edgeDisplay], null, edge)).toBe(edgeDisplay);
    expect(displayFor([main, edgeDisplay], 99, edge)).toBe(edgeDisplay); // the id changed after plugging it in again
  });
  it('is not connected otherwise, and never takes the main display by itself', () => {
    expect(displayFor([main], null, edge)).toBeUndefined();
    expect(displayFor([main], null, { name: 'Side', width: 1920, height: 1080 })).toBeUndefined();
  });
});

describe('settings from before setups', () => {
  it('starts a first run on the side display', () => {
    const s = settings([], [main, edgeDisplay]);
    expect(s.setup.screen.width).toBe(2561);
    expect(s.hudDisplayId).toBe(2);
    expect([s.layouts[0].cols, s.layouts[0].rows]).toEqual([24, 6]);
  });
  it('keeps existing pages as they are, also when the Edge is unplugged', () => {
    const pages = starterLayouts(24, 6), before = structuredClone(pages);
    const s = settings(pages, [main], { hudDisplayId: 2 });
    expect(s.layouts).toEqual(before);
    expect(s.setup.screen).toEqual(edge);
    expect(s.hudDisplayId).toBe(2);
    expect(settings(structuredClone(before), [main]).hudDisplayId).toBeNull(); // so the HUD does not cover the main display
  });
});

describe('several setups', () => {
  it('builds for a screen that is not connected and leaves the others alone', () => {
    const s = settings(), before = structuredClone(s.layouts);
    const two = withEdge();
    expect([two.setup.name, two.layouts[0].cols, two.layouts[0].rows]).toEqual(['Edge', 24, 6]);
    expect(two.otherSetups[0].layouts.map((l) => l.items.length)).toEqual(before.map((l) => l.items.length));
  });
  it('switches there and back without changing anything', () => {
    const two = withEdge();
    two.activeLayout = 'foot';
    const back = switchSetup(switchSetup(two, two.otherSetups[0].id), two.setup.id);
    expect(back).toEqual(two);
    expect(switchSetup(two, 'nope')).toBe(two);
  });
  it('copies pages, fitted to the new screen, without touching the originals', () => {
    const two = withEdge(), before = structuredClone(two.layouts), n = before.reduce((a, l) => a + l.items.length, 0);
    const { setup, dropped } = newSetup(two, '', { name: 'Tiny', width: 800, height: 480 }, null, 'copy');
    expect(two.layouts).toEqual(before);
    expect(setup.name).toBe('Tiny');
    expect(dropped).toBeGreaterThan(0);
    expect(setup.layouts.reduce((a, l) => a + l.items.length, 0) + dropped).toBe(n);
    expect(fitPages(setup.layouts, setup.screen)).toBe(0);
  });
  it('deletes the open setup but never the last one', () => {
    const one = deleteSetup(withEdge());
    expect(one.setup.name).toBe('Main');
    expect(one.otherSetups).toEqual([]);
    expect(deleteSetup(one)).toBe(one);
  });
});

describe('setup files', () => {
  it('leaves out everything that belongs to this PC', () => {
    const s = { ...withEdge(), passphrase: 'secret-pass', gameFolder: 'C:\\Users\\someone', shipImages: { x: 'C:\\pics\\x.png' }, hudDisplayId: 77 };
    const raw = JSON.stringify(exportSetup(s));
    for (const t of ['secret-pass', 'someone', 'pics', 'hudDisplayId', 'passphrase']) expect(raw).not.toContain(t);
  });
  it('brings pages back the same on another PC, with working page buttons, beside what is there', () => {
    const from = withEdge();
    from.layouts[0].items[0] = { ...from.layouts[0].items[0], opts: { label: 'Go', page: 'flight', lights: { on: '#112233' } }, theme: 'cockpit' };
    from.layouts[0].frames = [{ id: 'f', title: 'Power', x: 0, y: 0, w: 4, h: 4 }];
    const other = settings(), had = structuredClone(other.layouts);
    const got = importSetup(other, read(exportSetup(from)), false);
    const plain = (ls: Layout[]) => ls.map((l) => ({ ...l, items: l.items.map(({ uid: _, ...i }) => i), frames: l.frames?.map(({ id: _, ...f }) => f) }));
    expect(plain(got.layouts)).toEqual(plain(from.layouts));
    expect(got.setup.screen).toEqual(edge);
    expect(got.otherSetups[0].layouts).toEqual(had);
    expect(importSetup(got, read(exportSetup(from)), false).setup.name).toBe('Edge (2)');
  });
  it('changes light colours and alert limits only when asked', () => {
    const from = withEdge();
    from.lights = { preset: 'custom', palette: { ...from.lights.palette, on: '#123456' } };
    from.alerts = { hull: { enabled: false, a: 12 } };
    const f = read(exportSetup(from));
    expect(importSetup(settings(), f, false).lights.palette.on).not.toBe('#123456');
    const s = importSetup(settings(), f, true);
    expect(s.lights.palette.on).toBe('#123456');
    expect(s.alerts).toEqual({ hull: { enabled: false, a: 12 } });
  });
  it('turns away other files, damaged files and newer versions', () => {
    const f = exportSetup(withEdge());
    for (const raw of ['', 'hello', '[]', 'null', '{"layouts":[]}']) expect(readSetup(raw)).toHaveProperty('error');
    for (const bad of [{ ...f, layouts: [] }, { ...f, screen: { width: 0, height: 9 } }, { ...f, layouts: [f.layouts[0], f.layouts[0]] }]) expect(readSetup(JSON.stringify(bad))).toHaveProperty('error');
    expect(readSetup(JSON.stringify({ ...f, version: 2 }))).toEqual({ error: expect.stringContaining('newer version') });
    expect(readSetup(`\uFEFF${JSON.stringify(f)}`)).toHaveProperty('file');
  });
  it('drops blocks it does not know and values that are not what they should be', () => {
    const f = structuredClone(exportSetup(withEdge())) as unknown as { layouts: { items: Record<string, unknown>[] }[] };
    const n = f.layouts[0].items.length;
    f.layouts[0].items[0].block = 'from_the_future';
    f.layouts[0].items[1].opts = { action: '"><img>', look: 'a b', label: 7, lights: { on: 'red;x' }, holdMs: -1, junk: 1 };
    const r = readSetup(JSON.stringify(f));
    if ('error' in r) throw new Error(r.error);
    expect(r.skipped).toBe(1);
    expect(r.file.layouts[0].items).toHaveLength(n - 1);
    expect(r.file.layouts[0].items[0].opts).toBeUndefined();
  });
});
