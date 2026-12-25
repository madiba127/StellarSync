import { describe, expect, it } from 'vitest';
import { buildFrame, initialState, FAKE_ACTIONS } from '../src/mock/scenario';
import { BLOCKS, BUTTON_LOOKS, SPLIT_PAIRS, actionModel, findView, type Ctx } from '../src/shared/blocks';
import { CELL, GAP, PAD, FRAME_EDGE, FRAME_TITLE, THEME_NAMES, frameFits, frameOf, normalise, placeInFrame, type Layout } from '../src/shared/layout';
import { renderBlock } from '../src/renderer/render';
import { frameHtml } from '../src/renderer/looks';
import actions from '../src/shared/actions-fallback.json';

const ctx: Ctx = { link: { status: 'connected' }, now: 0, events: [], trace: () => '' };
const ship = () => buildFrame(5, 1, initialState());
const known = new Set((actions as { name: string }[]).map((a) => a.name));

describe('ON / OFF key', () => {
  it('only uses actions the game has', () => {
    for (const p of SPLIT_PAIRS) { expect(known.has(p.on), p.on).toBe(true); expect(known.has(p.off), p.off).toBe(true); }
  });
  it('lights the half that matches the ship and sends the right action from each half', () => {
    const s = initialState();
    FAKE_ACTIONS.v_lights_on!(s);
    const m = findView('split_key', 'split')!.view.render(buildFrame(5, 1, s), ctx, { action: 'lights' });
    expect(m.options!.map((o) => [o.label, o.act, o.active])).toEqual([['ON', 'v_lights_on', true], ['OFF', 'v_lights_off', false]]);
    const html = renderBlock(m, 'tiles', 2, 2, { uid: 'u' });
    expect(html).toContain('data-act="v_lights_on"');
    expect(html).toContain('data-act="v_lights_off"');
  });
  it('calls the gear halves DOWN and UP, and lights neither with no ship', () => {
    const m = findView('split_key', 'split')!.view.render({}, ctx, { action: 'gear' });
    expect(m.options!.map((o) => o.label)).toEqual(['DOWN', 'UP']);
    expect(m.options!.some((o) => o.active)).toBe(false);
    expect(m.idle).toBe(true);
  });
});

describe('button wording', () => {
  const act = (o: object, view = 'button', f = ship()) => BLOCKS.find((b) => b.id === 'action')!.views.find((v) => v.id === view)!.render(f, ctx, o);
  it('fits the action by itself', () => {
    expect(act({ action: 'v_toggle_all_doors', look: 'toggle' }).legend).toEqual(['OPEN', 'CLOSE']);
    expect(act({ action: 'v_toggle_all_doorlocks', look: 'rocker' }).legend).toEqual(['LOCK', 'UNLOCK']);
    expect(act({ action: 'v_lights', look: 'toggle' }).legend).toEqual(['ON', 'OFF']);
  });
  it('can be picked per button, for the switch words and the state', () => {
    const s = initialState();
    const word = (view: string) => act({ action: 'v_lights', words: 'open' }, view, buildFrame(5, 1, s)).value;
    for (const view of ['button', 'small', 'strip', 'wide']) expect(word(view), view).toBe('CLOSED');
    s.lights = true;
    for (const view of ['button', 'small', 'strip', 'wide']) expect(word(view), view).toBe('OPEN');
    expect(act({ action: 'v_toggle_all_portlocks', words: 'lock' }).value).toBe('LOCK / UNLOCK');
    const html = renderBlock(act({ action: 'v_lights', words: 'open', look: 'toggle' }), 'tiles', 2, 2, { uid: 'u' });
    expect(html).toContain('>OPEN<');
    expect(html).toContain('>CLOSE<');
    expect(html).not.toContain('>OFF<');
  });
  it('works on the split key, with doors sending open and close', () => {
    const split = (o: object) => findView('split_key', 'strip')!.view.render(ship(), ctx, o).options!.map((x) => [x.label, x.act]);
    expect(split({ action: 'doors' })).toEqual([['OPEN', 'v_open_all_doors'], ['CLOSE', 'v_close_all_doors']]);
    expect(split({ action: 'lights', words: 'open' })).toEqual([['OPEN', 'v_lights_on'], ['CLOSE', 'v_lights_off']]);
  });
});

describe('themes', () => {
  it('change every view of every block', () => {
    const c: Ctx = { ...ctx, pages: { page: 'm', pages: [{ id: 'm', name: 'Main' }], autoPages: true } };
    for (const b of BLOCKS) for (const v of b.views) {
      const m = v.render(ship(), c, b.action ? { action: 'v_lights' } : { page: 'm' });
      const drawn = THEME_NAMES.map(([t]) => renderBlock(m, t, v.w, v.h, { uid: 'u', now: 0 }).replace(/(on|t)-(terminal|tiles|deepspace|cockpit)/g, ''));
      expect(new Set(drawn).size, `${b.id}/${v.id}`).toBe(THEME_NAMES.length);
    }
  });
  it('change every button look and section frame', () => {
    for (const l of BUTTON_LOOKS) {
      const m = actionModel(ship(), { action: 'v_lights', look: l.id });
      expect(new Set(THEME_NAMES.map(([t]) => renderBlock(m, t, 2, 2, { uid: 'u' }).replace(/(on|t)-(terminal|tiles|deepspace|cockpit)/g, ''))).size, l.id).toBe(THEME_NAMES.length);
    }
    const f = { id: 'f', title: 'F', x: 0, y: 0, w: 2, h: 2 };
    expect(new Set(THEME_NAMES.map(([t]) => frameHtml(f, '#ff0000', t))).size).toBe(THEME_NAMES.length);
  });
});

describe('cockpit blocks', () => {
  it('power switches send their toggles and follow the ship', () => {
    const m = findView('power_bank', 'bank')!.view.render(ship(), ctx, {});
    expect(m.cells!.map((c) => c.act)).toEqual(['v_power_toggle', 'v_power_toggle_thrusters', 'v_power_toggle_shields', 'v_power_toggle_weapons']);
    expect(renderBlock(m, 'tiles', 4, 2, { uid: 'u' }).match(/data-act="v_power/g)?.length).toBe(4);
  });
  it('flight instruments read heading, speed and radar altitude', () => {
    const f = ship();
    const i = f.vehicle!.state!.flight!.instruments!;
    for (const v of ['stack', 'row']) {
      const m = findView('flight_instruments', v)!.view.render(f, ctx, {});
      expect(m.instr!.speed).toBe(i.speed);
      expect(m.instr!.heading).toBe(i.heading);
      expect(m.instr!.ralt).toBe(i.altitude == null ? null : i.radar_altitude);
      expect(renderBlock(m, 'tiles', v === 'stack' ? 4 : 6, v === 'stack' ? 4 : 2, { uid: 'u' })).toContain(`${Math.round(i.speed)}`);
    }
    expect(findView('flight_instruments', 'stack')!.view.render({}, ctx, {}).idle).toBe(true);
  });
  it('draws the new button looks with one action each', () => {
    const act = BLOCKS.find((b) => b.id === 'action')!;
    const cases: [string, object][] = [['wide', { action: 'v_flightready' }], ['wide', { action: 'v_flightready', look: 'hazard' }], ['wide', { action: 'v_self_destruct', look: 'cover' }],
      ['slide', { action: 'v_eject', look: 'eject' }], ['button', { action: 'v_toggle_qdrive_engagement', look: 'round' }]];
    for (const [view, o] of cases) {
      const v = act.views.find((x) => x.id === view)!;
      const html = renderBlock(v.render(ship(), ctx, o), 'tiles', v.w, v.h, { uid: 'u' });
      expect(html.match(/data-act=/g)?.length, `${view} ${JSON.stringify(o)}`).toBe(1);
    }
  });
});

describe('section frames', () => {
  const l = (): Layout => ({ id: 'p', name: 'P', cols: 12, rows: 3, theme: 'tiles', items: [
    { uid: 'a', block: 'speed', view: 'digits', x: 1, y: 0, w: 1, h: 1 },
    { uid: 'b', block: 'speed', view: 'digits', x: 3, y: 0, w: 1, h: 1 },
  ], frames: [{ id: 'f', title: 'Power', x: 0, y: 0, w: 3, h: 2 }] });
  it('finds the frame a block sits wholly inside', () => {
    expect(frameOf(l(), l().items[0]!)?.id).toBe('f');
    expect(frameOf(l(), l().items[1]!)).toBeUndefined();
    expect(frameOf(l(), { x: 2, y: 0, w: 2, h: 1 })).toBeUndefined();
  });
  it('shrinks blocks inside so they stay within the frame, below its title', () => {
    const f = l().frames![0]!;
    const fw = f.w * CELL + (f.w - 1) * GAP, fh = f.h * CELL + (f.h - 1) * GAP;
    for (let x = 0; x < f.w; x++) for (let y = 0; y < f.h; y++) {
      const at = placeInFrame(f, { x, y, w: 1, h: 1 });
      expect(at.scale).toBeLessThan(1);
      expect(at.left).toBeGreaterThanOrEqual(PAD + FRAME_EDGE - 0.01);
      expect(at.top).toBeGreaterThanOrEqual(PAD + FRAME_TITLE);
      expect(at.left + CELL * at.scale).toBeLessThanOrEqual(PAD + fw - FRAME_EDGE + 0.01);
      expect(at.top + CELL * at.scale).toBeLessThanOrEqual(PAD + fh + 0.01);
    }
  });
  it('keeps frames apart and on the grid', () => {
    const fr = l().frames!;
    expect(frameFits(fr, { x: 2, y: 1, w: 2, h: 1 }, 12, 3)).toBe(false);
    expect(frameFits(fr, { x: 3, y: 0, w: 2, h: 3 }, 12, 3)).toBe(true);
    expect(frameFits(fr, { x: 11, y: 0, w: 2, h: 1 }, 12, 3)).toBe(false);
    const small = { ...l(), cols: 2 };
    normalise(small);
    expect(small.frames).toEqual([]);
  });
  it('escapes the title', () => {
    expect(frameHtml({ id: 'f', title: '<b>x', x: 0, y: 0, w: 1, h: 1 }, '#ff0000')).toContain('&lt;B&gt;X');
  });
});
