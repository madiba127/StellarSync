import { describe, expect, it } from 'vitest';
import { buildFrame, initialState } from '../src/mock/scenario';
import { commandFromAct, parseCommand } from '../src/shared/control';
import type { TelemetryFrame } from '../src/shared/frame';
import { starterLayouts } from '../src/shared/layout';
import { ContextTracker, SETTLE_MS, contextOf, pageFor, stepPage } from '../src/shared/pages';

const ship = buildFrame(5, 1, initialState());
const foot = buildFrame(80, 1, initialState());
const seated = (crew_role: string): TelemetryFrame => ({ actor: { state: { ...foot.actor!.state!, locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role } } });

describe('where the player is', () => {
  it('tells ship, crew seat, on foot and unknown apart', () => {
    expect(contextOf(ship)).toBe('ship');
    expect(contextOf(foot)).toBe('foot');
    expect(contextOf(seated('ACTOR_CREW_ROLE_GUNNER'))).toBe('ship');
    expect(contextOf(seated('ACTOR_CREW_ROLE_UNSPECIFIED'))).toBeNull();
    expect(contextOf({})).toBeNull();
  });
  it('reports a move once, after it has settled', () => {
    const t = new ContextTracker();
    expect(t.update(ship, 0)).toBeNull();
    expect(t.update(ship, SETTLE_MS)).toBe('ship');
    expect(t.update(ship, SETTLE_MS + 50)).toBeNull();
    expect(t.update(foot, 1000)).toBeNull();
    expect(t.update(ship, 1100)).toBeNull(); // a flicker
    expect(t.update(foot, 1200)).toBeNull();
    expect(t.update(foot, 1200 + SETTLE_MS)).toBe('foot');
  });
  it('keeps the place through menus and loading', () => {
    const t = new ContextTracker();
    t.update(ship, 0); t.update(ship, SETTLE_MS);
    expect(t.update({}, 5000)).toBeNull();
    expect(t.update(ship, 9000)).toBeNull();
    expect(t.current).toBe('ship');
  });
});

describe('pages', () => {
  const ls = starterLayouts(12, 3);
  it('steps both ways and wraps round', () => {
    expect(stepPage(ls, 'main', 1)!.id).toBe('flight');
    expect(stepPage(ls, 'foot', 1)!.id).toBe('main');
    expect(stepPage(ls, 'main', -1)!.id).toBe('foot');
  });
  it('finds the page for a place, or none', () => {
    expect(pageFor(ls, 'foot')!.id).toBe('foot');
    expect(pageFor(ls.slice(0, 1), 'foot')).toBeUndefined();
    expect(pageFor(ls, null)).toBeUndefined();
  });
});

describe('commands', () => {
  it('accepts the known commands and nothing else', () => {
    expect(parseCommand('{"type":"hud"}')).toEqual({ type: 'hud', show: undefined });
    expect(parseCommand('{"type":"step","by":-1}')).toEqual({ type: 'step', by: -1 });
    for (const bad of ['', 'null', '[]', '{"type":"step","by":7}', '{"type":"page"}', '{"type":"hud","show":"yes"}', '{"type":"trigger","action":"v_eject"}']) expect(parseCommand(bad)).toBeNull();
  });
  it('reads page zones but leaves game actions alone', () => {
    expect(commandFromAct('page:abc')).toEqual({ type: 'page', id: 'abc' });
    expect(commandFromAct('v_lights')).toBeNull();
  });
});
