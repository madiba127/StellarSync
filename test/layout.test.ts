import { describe, expect, it } from 'vitest';
import { BLOCKS, Traces, findView } from '../src/shared/blocks';
import { CELL, GAP, PAD, starterLayout, starterLayouts, fits, gridFor, gridPx, place, reflow, themeFor, upgradeLayout, type Layout } from '../src/shared/layout';
import { buildFrame, initialState } from '../src/mock/scenario';

describe('grid', () => {
  it('fits the Xeneon Edge as 24 × 6 cells', () => {
    expect(gridFor(2560, 720)).toEqual({ cols: 24, rows: 6 });
    expect(gridPx(24, 6).height).toBeLessThanOrEqual(720);
  });
  it('fits other monitors', () => {
    expect(gridFor(1920, 1080)).toEqual({ cols: 18, rows: 10 });
    expect(gridFor(3440, 1440)).toEqual({ cols: 32, rows: 13 });
  });
});

describe('layout', () => {
  it('makes a default Edge layout with no overlaps', () => {
    const l = starterLayout('flight', 24, 6);
    expect(l.items.length).toBeGreaterThan(12);
    for (const it of l.items) expect(fits(l.items, it, 24, 6, it.uid)).toBe(true);
  });
  it('fills every starter page without overlaps, and each has a page switch', () => {
    for (const [c, r] of [[24, 6], [18, 10], [32, 13]]) for (const l of starterLayouts(c, r)) {
      for (const it of l.items) expect(fits(l.items, it, c, r, it.uid)).toBe(true);
      expect(l.items.some((i) => i.block === 'pages'), `${l.name} ${c}×${r}`).toBe(true);
    }
    expect(starterLayouts(24, 6).map((l) => l.auto)).toEqual([undefined, 'ship', 'foot']);
  });
  it('refuses a block where there is no room', () => {
    const l = starterLayout('flight', 4, 4);
    expect(l.items).toHaveLength(1);
    expect(place(l, 'speed', 'digits')).toBeNull();
  });
  it('reflows to a smaller grid and reports what did not fit', () => {
    const l = starterLayout('flight', 24, 6);
    const n = l.items.length;
    const dropped = reflow(l, 8, 6);
    expect(l.items.length + dropped.length).toBe(n);
    for (const it of l.items) expect(it.x + it.w).toBeLessThanOrEqual(8);
  });
  it('mixed theme gives ship blocks Tiles and pilot blocks Terminal', () => {
    const base = { uid: 'a', x: 0, y: 0, w: 1, h: 1 };
    expect(themeFor({ ...base, block: 'hull', view: 'digits' }, { theme: 'mixed' })).toBe('tiles');
    expect(themeFor({ ...base, block: 'vitals', view: 'list' }, { theme: 'mixed' })).toBe('terminal');
    expect(themeFor({ ...base, block: 'speed', view: 'digits' }, { theme: 'mixed' })).toBe('deepspace');
    expect(themeFor({ ...base, block: 'speed', view: 'digits', theme: 'tiles' }, { theme: 'mixed' })).toBe('tiles');
  });
});

describe('pages from 0.3 and older', () => {
  const old = (): Layout => ({ id: 'p', name: 'P', cols: 12, rows: 3, theme: 'tiles', frames: [{ id: 'f', title: 'Gear', x: 3, y: 0, w: 2, h: 2 }], items: [
    { uid: 'a', block: 'speed', view: 'digits', x: 1, y: 2, w: 1, h: 1 },
    { uid: 'b', block: 'action', view: 'lever', x: 3, y: 0, w: 1, h: 2, opts: { action: 'v_toggle_landing_system' } },
    { uid: 'c', block: 'action', view: 'button', x: 4, y: 0, w: 1, h: 1, opts: { action: 'v_lights', look: 'hex' } },
    { uid: 'd', block: 'action', view: 'button', x: 4, y: 1, w: 1, h: 1, opts: { action: 'v_lights' }, theme: 'terminal' },
    { uid: 'e', block: 'gamelog', view: 'panel', x: 6, y: 0, w: 3, h: 2 },
  ] });
  it('keep every block in the same place at the same size', () => {
    const was = old(), l = old();
    expect(upgradeLayout(l)).toBe(true);
    expect(gridPx(l.cols, l.rows)).toEqual({ width: 12 * 200 + 11 * 12 + 24, height: 3 * 200 + 2 * 12 + 24 });
    l.items.forEach((it, i) => {
      const o = was.items[i]!;
      expect(PAD + it.x * (CELL + GAP)).toBe(12 + o.x * 212);
      expect(it.h * CELL + (it.h - 1) * GAP).toBe(o.h * 200 + (o.h - 1) * 12);
      const v = findView(it.block, it.view)!.view;
      expect([it.w, it.h]).toEqual([v.w, v.h]);
    });
    expect(l.frames![0]).toMatchObject({ x: 6, y: 0, w: 4, h: 4, theme: 'cockpit' });
  });
  it('keep the look of blocks that ignored the theme', () => {
    const l = old();
    upgradeLayout(l);
    expect(l.items.map((i) => i.theme)).toEqual([undefined, 'cockpit', 'deepspace', 'terminal', undefined]);
  });
  it('are changed only once, and new pages never', () => {
    const l = old();
    upgradeLayout(l);
    const once = structuredClone(l);
    expect(upgradeLayout(l)).toBe(false);
    expect(l).toEqual(once);
    for (const s of starterLayouts(24, 6)) expect(upgradeLayout(s)).toBe(false);
  });
});

describe('small buttons', () => {
  it('take one square, and standard blocks still line up around them', () => {
    const l: Layout = { id: 'p', grid: 2, name: 'P', cols: 24, rows: 6, theme: 'tiles', items: [] };
    expect(place(l, 'action', 'small')).toMatchObject({ x: 0, y: 0, w: 1, h: 1 });
    expect(place(l, 'action', 'small')).toMatchObject({ x: 0, y: 1 });
    expect(place(l, 'speed', 'digits')).toMatchObject({ x: 0, y: 2, w: 2, h: 2 });
    expect(place(l, 'action', 'strip')).toMatchObject({ x: 0, y: 4, w: 2, h: 1 });
  });
});

describe('blocks', () => {
  const ctx = () => ({ link: { status: 'connected' as const, rate: 20 }, now: Date.now(), events: [], trace: new Traces().trace.bind(new Traces()) });
  it('every view renders for a ship frame, an on-foot frame and an empty frame without throwing', () => {
    const s = initialState();
    const frames = [buildFrame(5, 1, s), buildFrame(80, 2, s), {}];
    for (const f of frames) for (const b of BLOCKS) for (const v of b.views) {
      const m = v.render(f, ctx(), b.action ? { action: 'v_lights' } : {});
      expect(m.label, `${b.id}/${v.id}`).toBeTruthy();
    }
  });
  it('maps shield faces in API order Front, Back, Left, Right to percent', () => {
    const f = buildFrame(5, 1, initialState());
    f.vehicle!.state!.shields = { level: 0.5, faces: [1, 0.25, 0.5, 0] };
    const m = findView('shields', 'holo')!.view.render(f, ctx(), {});
    expect(m.faces).toEqual([100, 25, 50, 0]);
  });
  it('shows no-ship blocks as idle on foot', () => {
    const m = findView('speed', 'digits')!.view.render(buildFrame(80, 1, initialState()), ctx(), {});
    expect(m.idle).toBe(true);
  });
});
