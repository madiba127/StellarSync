import { describe, expect, it } from 'vitest';
import { BLOCKS, Traces, findView } from '../src/shared/blocks';
import { starterLayout, starterLayouts, fits, gridFor, gridPx, place, reflow, themeFor } from '../src/shared/layout';
import { buildFrame, initialState } from '../src/mock/scenario';

describe('grid', () => {
  it('fits the Xeneon Edge as 12 × 3 cells', () => {
    expect(gridFor(2560, 720)).toEqual({ cols: 12, rows: 3 });
    expect(gridPx(12, 3).height).toBeLessThanOrEqual(720);
  });
  it('fits other monitors', () => {
    expect(gridFor(1920, 1080)).toEqual({ cols: 9, rows: 5 });
    expect(gridFor(3440, 1440)).toEqual({ cols: 16, rows: 6 });
  });
});

describe('layout', () => {
  it('makes a default Edge layout with no overlaps', () => {
    const l = starterLayout('flight', 12, 3);
    expect(l.items.length).toBeGreaterThan(12);
    for (const it of l.items) expect(fits(l.items, it, 12, 3, it.uid)).toBe(true);
  });
  it('fills every starter page without overlaps, and each has a page switch', () => {
    for (const [c, r] of [[12, 3], [9, 5], [16, 6]]) for (const l of starterLayouts(c, r)) {
      for (const it of l.items) expect(fits(l.items, it, c, r, it.uid)).toBe(true);
      expect(l.items.some((i) => i.block === 'pages'), `${l.name} ${c}×${r}`).toBe(true);
    }
    expect(starterLayouts(12, 3).map((l) => l.auto)).toEqual([undefined, 'ship', 'foot']);
  });
  it('refuses a block where there is no room', () => {
    const l = starterLayout('flight', 2, 2);
    expect(l.items).toHaveLength(1);
    expect(place(l, 'speed', 'digits')).toBeNull();
  });
  it('reflows to a smaller grid and reports what did not fit', () => {
    const l = starterLayout('flight', 12, 3);
    const n = l.items.length;
    const dropped = reflow(l, 4, 3);
    expect(l.items.length + dropped.length).toBe(n);
    for (const it of l.items) expect(it.x + it.w).toBeLessThanOrEqual(4);
  });
  it('mixed theme gives ship blocks Tiles and pilot blocks Terminal', () => {
    const base = { uid: 'a', x: 0, y: 0, w: 1, h: 1 };
    expect(themeFor({ ...base, block: 'hull', view: 'digits' }, { theme: 'mixed' })).toBe('tiles');
    expect(themeFor({ ...base, block: 'vitals', view: 'list' }, { theme: 'mixed' })).toBe('terminal');
    expect(themeFor({ ...base, block: 'speed', view: 'digits' }, { theme: 'mixed' })).toBe('deepspace');
    expect(themeFor({ ...base, block: 'speed', view: 'digits', theme: 'tiles' }, { theme: 'mixed' })).toBe('tiles');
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
