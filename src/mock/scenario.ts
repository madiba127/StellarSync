import type { TelemetryFrame } from '../shared/frame';

/**
 * Synthetic telemetry for demos and tests, cycling through flight, quantum travel and on-foot phases.
 * Every value is invented. The ship is a real model (the Aegis Gladius) only so demo mode can show the
 * RSI hologram; everything else uses placeholder names.
 */
export type Phase = 'flight' | 'quantum' | 'foot';

export interface ScenarioState {
  gear: boolean;
  lights: boolean;
  vtol: boolean;
  doorsOpen: boolean;
  doorsLocked: boolean;
  esp: boolean;
  gsafe: boolean;
  coupled: boolean;
  limiter: boolean;
  mode: 'VEHICLE_MASTER_MODE_NAVIGATION' | 'VEHICLE_MASTER_MODE_SCM';
  power: boolean;
  shieldsPowered: boolean;
  weaponsPowered: boolean;
  thrustersPowered: boolean;
  gPeak: number;
  helmet: boolean;
  /** when the gear lever was last moved, so the demo shows the gear travelling */
  gearMovedAt: number;
}

export function initialState(): ScenarioState {
  return {
    gear: false, lights: false, vtol: false, doorsOpen: false, doorsLocked: true, esp: true, gsafe: true,
    coupled: true, limiter: true, mode: 'VEHICLE_MASTER_MODE_SCM', power: true, shieldsPowered: true,
    weaponsPowered: true, thrustersPowered: true, gPeak: 0, helmet: true, gearMovedAt: 0,
  };
}

const CYCLE_S = 90;

export function phaseAt(t: number): Phase {
  const p = (t % CYCLE_S) / CYCLE_S;
  return p < 0.5 ? 'flight' : p < 0.75 ? 'quantum' : 'foot';
}

const avail = (on: boolean) => ({ enabled: true, active: on });
const dep = (on: boolean) => (on ? 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' : 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED');
const wave = (t: number, period: number, lo: number, hi: number, phase = 0) =>
  lo + (hi - lo) * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / period + phase));
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Build the frame for time t (seconds since start) and sequence number seq. */
export function buildFrame(t: number, seq: number, s: ScenarioState, now = Date.now()): TelemetryFrame {
  const phase = phaseAt(t);
  const inShip = phase !== 'foot';
  const cyc = t % CYCLE_S;
  const g = wave(t, 7, 0.6, 4.2);
  s.gPeak = Math.max(s.gPeak, g);
  const speed = phase === 'quantum' ? 0 : wave(t, 23, 120, 1180);
  const hit = Math.sin(t / 3) > 0.92;
  const faces = [wave(t, 17, 0.35, 1), wave(t, 13, 0.1, 0.9, 1), wave(t, 19, 0.5, 1, 2), wave(t, 11, 0.2, 0.95, 3)];
  const qtProgress = phase === 'quantum' ? (cyc - CYCLE_S * 0.5) / (CYCLE_S * 0.25) : 0;
  const qtState = phase !== 'quantum' ? 'QUANTUM_TRAVEL_STATE_IDLE'
    : qtProgress < 0.25 ? 'QUANTUM_TRAVEL_STATE_ALIGNING' : qtProgress < 0.95 ? 'QUANTUM_TRAVEL_STATE_TRAVELING' : 'QUANTUM_TRAVEL_STATE_COOLDOWN';
  const traveling = qtState === 'QUANTUM_TRAVEL_STATE_TRAVELING';
  const remaining = traveling ? (1 - (qtProgress - 0.25) / 0.7) * 8.39e9 : undefined;
  const ann = (bad: boolean, warn = false) =>
    bad ? 'ANNUNCIATOR_STATE_MAJOR_FLASHING' : warn ? 'ANNUNCIATOR_STATE_MINOR_ON' : 'ANNUNCIATOR_STATE_NOMINAL';
  const hr = wave(t, 2, 96, 118) + (phase === 'foot' ? 10 : 0);

  const frame: TelemetryFrame = {
    header: { sequence: seq, game_time_unix_ms: now },
    game: {
      state: 'GAME_STATE_IN_GAME', menu_open: false, game_mode: 'SC_Default',
      debug: {
        fps: wave(t, 9, 52, 78), frame_time_ms: 1000 / wave(t, 9, 52, 78), main_thread_ms: wave(t, 5, 8, 13),
        render_thread_ms: wave(t, 6, 5, 9), gpu_ms: wave(t, 7, 8, 14),
        vram: { used_mb: Math.round(wave(t, 40, 7800, 9400)), budget_mb: 12288 },
        network: { ping_ms: wave(t, 8, 28, 52), packet_loss_percent: Math.sin(t / 5) > 0.97 ? 1.2 : 0, bits_per_second_in: 772000, bits_per_second_out: 95000 },
        server: { fps: wave(t, 30, 8, 30), min_frame_time_ms: 33, max_frame_time_ms: 120, hitch_count: Math.floor(t / 20) },
        universe_time_unix_ms: now, shard_id: 'demo-shard-001', shard_name: 'Demo Shard',
      },
    },
    events: { events: [] },
    actor: {
      vitals: {
        health: { current: 92, max: 100 }, oxygen: { current: 96, max: 100 },
        hunger: { current: wave(t, 300, 35, 60), max: 100 }, thirst: { current: wave(t, 240, 40, 70), max: 100 },
        body_temperature: { current: 37.1, max: 42 }, heart_rate: hr, gravity: inShip ? 1 : 0.32, pressure: inShip ? 1 : 0.1,
        intoxication_level: 0,
      },
      state: {
        locomotion: inShip ? 'ACTOR_LOCOMOTION_STATE_SEATED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT',
        crew_role: inShip ? 'ACTOR_CREW_ROLE_PILOT' : 'ACTOR_CREW_ROLE_UNSPECIFIED',
        seat_name: inShip ? 'Pilot seat' : '',
        // a payout with each demo contract (see fake-log.ts), then a purchase
        uec_balance: 1245300 + 45000 * Math.floor((t + 15) / 30) - 1250 * Math.floor((t + 5) / 30),
        operator_mode: inShip ? (phase === 'quantum' ? 'ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION' : 'ACTOR_OPERATOR_MODE_FLIGHT') : null,
        location: {
          hierarchy: [
            { id: 'sys', display_name: 'Demo System' },
            { id: 'pl', display_name: 'Demo Planet' },
            { id: 'moon', display_name: 'Demo Moon' },
          ],
          jurisdiction: { id: 'j', display_name: 'Demo Jurisdiction' },
          armistice_zone: phase === 'foot',
        },
        tracked_contract: {
          revision: 1,
          details: {
            contract_id: 'demo', title: 'Demo cargo run', giver_name: 'Demo Contractor',
            current_objective: { text: 'Deliver cargo to the drop-off' }, objectives_completed: 1, objectives_total: 3,
            ends_at_unix_ms: now + (2052 - (t % 2052)) * 1000,
          },
        },
        crime_stat: 0,
        player_name: 'Demo Pilot',
      },
      environment: { external_temperature: inShip ? -54 : 21, ambient_radiation_rate: 0.02, breathable_atmosphere: !inShip },
    },
  };

  if (inShip) {
    frame.vehicle = {
      state: {
        name: 'Aegis Gladius', class_name: 'AEGS_Gladius', manufacturer: 'Aegis Dynamics', type: 'VEHICLE_TYPE_SPACESHIP',
        lights_enabled: s.lights,
        doors: {
          open_state: s.doorsOpen ? 'DOOR_OPEN_STATE_OPENED' : 'DOOR_OPEN_STATE_CLOSED',
          lock_state: s.doorsLocked ? 'DOOR_LOCK_STATE_LOCKED' : 'DOOR_LOCK_STATE_UNLOCKED',
        },
        annunciators: {
          pwr: ann(!s.power), wpn: ann(false, !s.weaponsPowered), thr: ann(!s.thrustersPowered), shld: ann(false, faces[1] < 0.3),
          cool: ann(false), qdrv: ann(false), radr: ann(false), prox: ann(false, speed < 200), hit: ann(hit), misl: 'ANNUNCIATOR_STATE_OFF',
        },
        flight: {
          state: { is_landed: false, gear: now - s.gearMovedAt < 2500 ? (s.gear ? 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING' : 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING') : dep(s.gear), vtol: dep(s.vtol), transformation: null },
          settings: {
            ifcs_coupled: avail(s.coupled), ifcs_esp: avail(s.esp), ifcs_gravity_compensation: avail(true), ifcs_g_safe: avail(s.gsafe),
            ifcs_cruise_mode: avail(false), ifcs_speed_limiter: avail(s.limiter), ifcs_proximity_assist: avail(false),
            ifcs_stability: avail(true), ifcs_core: avail(true), ifcs_wind_compensation: avail(false),
          },
          instruments: {
            speed, hydrogen_fuel: clamp01(0.9 - t / 2000), quantum_fuel: clamp01(0.62 - t / 5000),
            g_meter: { current: g, max: s.gPeak },
            boost: { engaged: g > 3.5, output: clamp01((g - 3) / 1.2), reserves: wave(t, 21, 0.08, 1), critical: wave(t, 21, 0.08, 1) < 0.15 },
            altitude: wave(t, 60, 6000, 9000), radar_altitude: wave(t, 60, 400, 3000), vertical_speed_indicator: wave(t, 15, -260, 260),
            atmospheric_density: wave(t, 60, 0.05, 0.3), heading: (t * 6) % 360,
          },
        },
        power: {
          powerplants: s.power, engines: s.power && s.thrustersPowered, weapons: s.power && s.weaponsPowered, coolers: s.power,
          life_support: s.power, gravity_generators: s.power, sensors: s.power, shield_generators: s.power && s.shieldsPowered,
          shield_emitters: s.power && s.shieldsPowered,
        },
        shields: s.shieldsPowered ? { level: faces.reduce((a, b) => a + b, 0) / 4, faces } : { level: 0, faces: [0, 0, 0, 0] },
        health: wave(t, 120, 0.45, 1),
        master_mode: { mode: phase === 'quantum' ? 'VEHICLE_MASTER_MODE_NAVIGATION' : s.mode, spooled: true },
        quantum_travel: {
          state: qtState,
          spool_ratio: phase === 'quantum' ? clamp01(qtProgress * 4) : 1,
          calibration_ratio: phase === 'quantum' ? clamp01(qtProgress * 4) : 0,
          destination: phase === 'quantum' ? { id: 'dest', display_name: 'Demo Station' } : null,
          eta_seconds: traveling ? (remaining! / 8.39e9) * 83 : null,
          remaining_distance_m: remaining ?? null,
        },
      },
    };
    frame.weapons = {
      settings: {
        fallback_convergence_distance: true, magnified_ui: false, precision_lines: true, staggered_fire: true,
        use_lag_pips: false, use_single_pips: true, use_fading_pips: false, gimbals_locked: false,
      },
      preset_index: 1, preset_name: 'Guns',
      weapons: [
        { name: 'Demo Laser Cannon S3', is_powered: s.weaponsPowered, ready_to_fire: s.weaponsPowered, contained_in_preset: true },
        { name: 'Demo Laser Cannon S3', is_powered: s.weaponsPowered, ready_to_fire: s.weaponsPowered && Math.sin(t) > -0.6, contained_in_preset: true },
        { name: 'Demo Repeater S2', is_powered: false, ready_to_fire: false, contained_in_preset: true },
        { name: 'Demo Missile Rack', is_powered: s.weaponsPowered, ready_to_fire: false, contained_in_preset: false },
      ],
      countermeasures: [
        { type: 'COUNTERMEASURE_TYPE_DECOY', amount: 23 },
        { type: 'COUNTERMEASURE_TYPE_NOISE', amount: 5 },
      ],
    };
  }
  return frame;
}

/** Actions the fake game accepts, mirroring a few real action ids so touch buttons can be tried without the game. */
export const FAKE_ACTIONS: Record<string, (s: ScenarioState) => void> = {
  v_toggle_landing_system: (s) => { s.gear = !s.gear; s.gearMovedAt = Date.now(); },
  v_lights: (s) => { s.lights = !s.lights; },
  v_vtol_toggle: (s) => { s.vtol = !s.vtol; },
  v_toggle_all_doors: (s) => { s.doorsOpen = !s.doorsOpen; },
  v_toggle_all_doorlocks: (s) => { s.doorsLocked = !s.doorsLocked; },
  v_power_toggle: (s) => { s.power = !s.power; },
  v_power_toggle_shields: (s) => { s.shieldsPowered = !s.shieldsPowered; },
  v_power_toggle_weapons: (s) => { s.weaponsPowered = !s.weaponsPowered; },
  v_power_toggle_thrusters: (s) => { s.thrustersPowered = !s.thrustersPowered; },
  v_master_mode_set_nav: (s) => { s.mode = 'VEHICLE_MASTER_MODE_NAVIGATION'; },
  v_master_mode_set_scm: (s) => { s.mode = 'VEHICLE_MASTER_MODE_SCM'; },
  v_ifcs_toggle_esp: (s) => { s.esp = !s.esp; },
  v_ifcs_toggle_gforce_safety: (s) => { s.gsafe = !s.gsafe; },
  v_ifcs_vector_decoupling_toggle: (s) => { s.coupled = !s.coupled; },
  v_ifcs_speed_limiter_toggle: (s) => { s.limiter = !s.limiter; },
  v_ifcs_reset_gmeter_max: (s) => { s.gPeak = 0; },
  v_invoke_ping: () => {},
  v_starmap: () => {},
  v_flightready: () => {},
  v_toggle_qdrive_engagement: () => {},
  v_open_all_doors: (s) => { s.doorsOpen = true; },
  v_close_all_doors: (s) => { s.doorsOpen = false; },
  v_lock_all_doors: (s) => { s.doorsLocked = true; },
  v_unlock_all_doors: (s) => { s.doorsLocked = false; },
  v_lock_all_ports: () => {},
  v_unlock_all_ports: () => {},
  v_lights_on: (s) => { s.lights = true; },
  v_lights_off: (s) => { s.lights = false; },
  v_vtol_on: (s) => { s.vtol = true; },
  v_vtol_off: (s) => { s.vtol = false; },
  v_deploy_landing_system: (s) => { if (!s.gear) { s.gear = true; s.gearMovedAt = Date.now(); } },
  v_retract_landing_system: (s) => { if (s.gear) { s.gear = false; s.gearMovedAt = Date.now(); } },
  v_ifcs_vector_decoupling_on: (s) => { s.coupled = false; },
  v_ifcs_vector_decoupling_off: (s) => { s.coupled = true; },
  v_ifcs_speed_limiter_on: (s) => { s.limiter = true; },
  v_ifcs_speed_limiter_off: (s) => { s.limiter = false; },
  v_ifcs_gsafe_on: (s) => { s.gsafe = true; },
  v_ifcs_gsafe_off: (s) => { s.gsafe = false; },
  v_power_set_on: (s) => { s.power = true; },
  v_power_set_off: (s) => { s.power = false; },
  v_power_set_shields_on: (s) => { s.shieldsPowered = true; },
  v_power_set_shields_off: (s) => { s.shieldsPowered = false; },
  v_power_set_weapons_on: (s) => { s.weaponsPowered = true; },
  v_power_set_weapons_off: (s) => { s.weaponsPowered = false; },
  v_power_set_thrusters_on: (s) => { s.thrustersPowered = true; },
  v_power_set_thrusters_off: (s) => { s.thrustersPowered = false; },
};
