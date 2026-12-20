import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TelemetryClient } from '../src/main/telemetry';
import { startFakeGame, type FakeGame } from '../src/mock/fake-game';
import type { LinkState, TelemetryFrame } from '../src/shared/frame';

const protoDir = path.resolve(__dirname, '../proto');
let game: FakeGame;

beforeAll(async () => {
  game = await startFakeGame({ protoDir, passphrase: 'secret', intervalMs: 20 });
});
afterAll(async () => {
  await game.stop();
});

const waitFor = <T>(c: TelemetryClient, ev: string, pred: (v: T) => boolean, ms = 4000) =>
  new Promise<T>((resolve, reject) => {
    const to = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), ms);
    const h = (v: T) => {
      if (pred(v)) {
        clearTimeout(to);
        c.off(ev, h);
        resolve(v);
      }
    };
    c.on(ev, h);
  });

describe('TelemetryClient against the fake game', () => {
  it('streams decoded frames with snake_case fields and string enums', async () => {
    const c = new TelemetryClient(protoDir);
    const p = waitFor<TelemetryFrame>(c, 'frame', () => true);
    c.start({ host: '127.0.0.1', port: game.port, passphrase: 'secret' });
    const f = await p;
    c.stop();
    expect(f.header!.sequence).toBeGreaterThan(0);
    expect(f.game!.state).toBe('GAME_STATE_IN_GAME');
    expect(f.vehicle!.state!.flight!.instruments!.speed).toBeTypeOf('number');
    expect(f.vehicle!.state!.shields!.faces).toHaveLength(4);
    expect(f.actor!.state!.locomotion).toMatch(/^ACTOR_LOCOMOTION_STATE_/);
  });

  it('reports a wrong passphrase as unauthenticated', async () => {
    const c = new TelemetryClient(protoDir);
    const p = waitFor<LinkState>(c, 'link', (l) => l.status === 'unauthenticated');
    c.start({ host: '127.0.0.1', port: game.port, passphrase: 'nope' });
    const l = await p;
    c.stop();
    expect(l.message).toMatch(/passphrase/i);
  });

  it('reports a missing game as unavailable', async () => {
    const c = new TelemetryClient(protoDir);
    const p = waitFor<LinkState>(c, 'link', (l) => l.status === 'unavailable');
    c.start({ host: '127.0.0.1', port: 1, passphrase: 'x' });
    await p;
    c.stop();
  });

  it('triggers an action and the next frames reflect it', async () => {
    const c = new TelemetryClient(protoDir);
    c.start({ host: '127.0.0.1', port: game.port, passphrase: 'secret' });
    const before = await waitFor<TelemetryFrame>(c, 'frame', (f) => !!f.vehicle);
    const lights = before.vehicle!.state!.lights_enabled;
    const r = await c.trigger('v_lights');
    expect(r.status).toBe('TRIGGER_GAME_ACTION_STATUS_OK');
    const after = await waitFor<TelemetryFrame>(c, 'frame', (f) => !!f.vehicle && f.vehicle.state!.lights_enabled !== lights);
    expect(after.vehicle!.state!.lights_enabled).toBe(!lights);
    const unknown = await c.trigger('not_a_real_action');
    expect(unknown.status).toBe('TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION');
    const list = await c.listActions();
    expect(list.length).toBeGreaterThan(100);
    c.stop();
  });
});
