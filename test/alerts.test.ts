import { describe, expect, it } from 'vitest';
import { ALERT_RULES, AlertTracker, evaluate, numericLevel, ruleConfig } from '../src/shared/alerts';
import { actionModel } from '../src/shared/blocks';
import type { TelemetryFrame } from '../src/shared/frame';
import { DEFAULT_LIGHTS, effectivePalette } from '../src/shared/lights';
import { buildFrame, initialState } from '../src/mock/scenario';

const ship = (fuel: number, extra: Record<string, unknown> = {}): TelemetryFrame => ({
  vehicle: { state: { name: 'Test', class_name: 'T', manufacturer: '', type: 'VEHICLE_TYPE_SPACESHIP', lights_enabled: false,
    flight: { instruments: { speed: 100, hydrogen_fuel: fuel, radar_altitude: 5000 } as never }, ...extra } },
} as TelemetryFrame);

describe('alert rules', () => {
  const fuel = ALERT_RULES.find((r) => r.id === 'fuel')!;
  const cfg = ruleConfig(fuel);

  it('trips caution, then warning, as fuel drops', () => {
    expect(numericLevel(fuel, cfg, 40, null)).toBeNull();
    expect(numericLevel(fuel, cfg, 20, null)).toBe('caution');
    expect(numericLevel(fuel, cfg, 8, 'caution')).toBe('warning');
  });

  it('needs the value to recover past the margin before clearing', () => {
    expect(numericLevel(fuel, cfg, 26, 'caution')).toBe('caution');
    expect(numericLevel(fuel, cfg, 29, 'caution')).toBeNull();
    expect(numericLevel(fuel, cfg, 11, 'warning')).toBe('warning');
    expect(numericLevel(fuel, cfg, 14, 'warning')).toBe('caution');
  });

  it('uses the ship warning panel and skips disabled rules', () => {
    const f = ship(0.9, { annunciators: { pwr: 'ANNUNCIATOR_STATE_MINOR_ON', misl: 'ANNUNCIATOR_STATE_MAJOR_FLASHING', hit: 'ANNUNCIATOR_STATE_NOMINAL' } });
    const list = evaluate(f, undefined, new Map());
    expect(list).toEqual(expect.arrayContaining([
      { id: 'game.pwr', level: 'caution', text: 'PWR' },
      { id: 'game.misl', level: 'warning', text: 'MISL' },
    ]));
    expect(evaluate(f, { game: { enabled: false } }, new Map()).some((a) => a.id.startsWith('game.'))).toBe(false);
  });

  it('flashes a new alert until acknowledged, stays lit, and flashes again when it gets worse', () => {
    const t = new AlertTracker();
    t.update(ship(0.2), undefined);
    expect(t.view().caution).toMatchObject({ lit: true, flash: true, count: 1, first: 'FUEL 20%' });
    t.ack('caution');
    t.update(ship(0.19), undefined);
    expect(t.view().caution).toMatchObject({ lit: true, flash: false });
    t.update(ship(0.05), undefined);
    expect(t.view().warning).toMatchObject({ lit: true, flash: true });
    expect(t.view().caution.lit).toBe(false);
    t.update(ship(0.9), undefined);
    expect(t.view()).toMatchObject({ caution: { lit: false, flash: false }, warning: { lit: false, flash: false } });
  });

  it('runs against the demo frames without errors', () => {
    const t = new AlertTracker();
    for (const sec of [5, 30, 60, 80]) t.update(buildFrame(sec, 1, initialState()), undefined);
    expect(Array.isArray(t.view().list)).toBe(true);
  });
});

describe('lights', () => {
  it('lays a block\'s own colours over the global palette and ignores bad values', () => {
    const p = effectivePalette({ ...DEFAULT_LIGHTS.palette, on: '#112233' }, { caution: '#ffffff', warning: 'red' as never });
    expect(p.on).toBe('#112233');
    expect(p.caution).toBe('#ffffff');
    expect(p.warning).toBe(DEFAULT_LIGHTS.palette.warning);
  });

  it('shows the gear as moving while it travels', () => {
    const f = ship(1, { flight: { state: { is_landed: false, gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING' } } });
    expect(actionModel(f, { action: 'v_toggle_landing_system' }, 'lever')).toMatchObject({ kind: 'button', look: 'lever', light: 'moving', value: 'MOVING' });
    expect(actionModel(f, { action: 'v_eject', look: 'guarded' })).toMatchObject({ kind: 'button', look: 'guarded', hold: true });
  });
});

describe('looks', () => {
  it('draws every button look, view and zone block with lamp colours and touch zones', async () => {
    const { renderBlock } = await import('../src/renderer/render');
    const { BLOCKS, BUTTON_LOOKS, findView } = await import('../src/shared/blocks');
    const f = buildFrame(5, 1, initialState());
    const t = new AlertTracker();
    t.update(ship(0.05), undefined);
    const ctx = { link: { status: 'connected' as const }, now: 0, events: [], trace: () => '', alerts: t.view() };
    for (const look of BUTTON_LOOKS) {
      const html = renderBlock(actionModel(f, { action: 'v_lights', look: look.id }), 'tiles', 1, 1, { uid: 'u' });
      expect(html, look.id).toContain('--l-on:');
      if (look.id !== 'standard') expect(html, look.id).toContain('data-act="v_lights"');
    }
    for (const id of ['master', 'alert_list', 'fa_panel', 'mode_select']) {
      for (const v of BLOCKS.find((b) => b.id === id)!.views) {
        const html = renderBlock(v.render(f, ctx, {}), 'tiles', v.w, v.h, { uid: 'u' });
        expect(html.length, `${id}/${v.id}`).toBeGreaterThan(100);
      }
    }
    const caps = renderBlock(findView('master', 'pair')!.view.render(f, ctx, {}), 'tiles', 2, 1, { uid: 'u' });
    expect(caps).toContain('data-ack="warning"');
    expect(caps).toContain('lk-blink');
  });
});
