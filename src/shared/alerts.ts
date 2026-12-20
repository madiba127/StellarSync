import type { AnnunciatorState, TelemetryFrame } from './frame';

/**
 * Master caution and master warning. Each rule watches one telemetry value. A rule that trips lights the
 * caution or warning cap and makes it flash until the player taps it. The cap stays lit while the problem
 * lasts and goes dark by itself once every alert has cleared.
 */

export type AlertLevel = 'caution' | 'warning';

export interface AlertRuleConfig {
  enabled: boolean;
  /** below/above rules: the caution limit. range rules: the low limit. */
  a?: number;
  /** below/above rules: the warning limit (unset = no warning). range rules: the high limit. */
  b?: number;
}

export interface AlertRule {
  id: string;
  name: string;
  /** who it is about, for the designer */
  where: 'ship' | 'you';
  /** below: alert when the value drops under a limit. above: over a limit. range: outside [a, b]. flag: on or off. */
  kind: 'below' | 'above' | 'range' | 'flag';
  unit: string;
  /** how far past the limit a value must recover before the alert clears, so it does not flicker */
  margin: number;
  /** level for flag and range rules */
  level?: AlertLevel;
  defaults: AlertRuleConfig;
  help: string;
  /** short text for the alert list, from the current value */
  label: string;
  read(f: TelemetryFrame, events: { at: number; type: string }[], now: number): number | boolean | null | undefined;
}

const veh = (f: TelemetryFrame) => f.vehicle?.state ?? null;
const pctOf = (g?: { current: number; max: number } | null) => (g && g.max > 0 ? (g.current / g.max) * 100 : null);

const ANN_LABEL: Record<string, string> = { pwr: 'PWR', wpn: 'WPN', thr: 'THR', shld: 'SHLD', cool: 'COOL', qdrv: 'QDRV', radr: 'RADR', prox: 'PROX', hit: 'HIT', misl: 'MISL' };
const minor = (s: AnnunciatorState) => s === 'ANNUNCIATOR_STATE_MINOR_FLASHING' || s === 'ANNUNCIATOR_STATE_MINOR_ON';
const major = (s: AnnunciatorState) => s === 'ANNUNCIATOR_STATE_MAJOR_FLASHING' || s === 'ANNUNCIATOR_STATE_MAJOR_ON';

export const ALERT_RULES: AlertRule[] = [
  {
    id: 'hull', name: 'Hull damage', where: 'ship', kind: 'below', unit: '%', margin: 5, defaults: { enabled: true, a: 50, b: 25 },
    help: 'Ship health, counting all damage.', label: 'HULL', read: (f) => { const h = veh(f)?.health; return h == null ? null : h * 100; },
  },
  {
    id: 'shields', name: 'Shields low', where: 'ship', kind: 'below', unit: '%', margin: 5, defaults: { enabled: true, a: 30, b: 10 },
    help: 'Overall shield level.', label: 'SHIELDS', read: (f) => { const s = veh(f)?.shields; return s ? s.level * 100 : null; },
  },
  {
    id: 'fuel', name: 'Hydrogen fuel', where: 'ship', kind: 'below', unit: '%', margin: 3, defaults: { enabled: true, a: 25, b: 10 },
    help: 'Fuel for the main engines.', label: 'FUEL', read: (f) => { const x = veh(f)?.flight?.instruments?.hydrogen_fuel; return x == null ? null : x * 100; },
  },
  {
    id: 'qfuel', name: 'Quantum fuel', where: 'ship', kind: 'below', unit: '%', margin: 3, defaults: { enabled: true, a: 20, b: 5 },
    help: 'Fuel for quantum travel. Ships without a quantum tank are skipped.', label: 'QT FUEL', read: (f) => { const x = veh(f)?.flight?.instruments?.quantum_fuel; return x == null ? null : x * 100; },
  },
  {
    id: 'game', name: 'Ship warning panel', where: 'ship', kind: 'flag', unit: '', margin: 0, defaults: { enabled: true },
    help: 'The ship\'s own warning lights: power, weapons, thrusters, shields, coolers, quantum drive, radar, proximity, hits and missiles. Minor ones light caution, major ones light warning.',
    label: 'PANEL', read: () => null,
  },
  {
    id: 'cm', name: 'Countermeasures empty', where: 'ship', kind: 'flag', level: 'caution', unit: '', margin: 0, defaults: { enabled: true },
    help: 'Flares or chaff are used up.', label: 'CM EMPTY', read: (f) => { const c = f.weapons?.countermeasures; return c && c.length ? c.some((x) => x.amount <= 0) : null; },
  },
  {
    id: 'gearup', name: 'Gear up near the ground', where: 'ship', kind: 'below', unit: 'm', margin: 10, level: 'caution', defaults: { enabled: true, a: 30 },
    help: 'Near a planet, flying slower than 30 m/s with the gear up and the ground closer than this.', label: 'GEAR UP',
    read: (f) => {
      const v = veh(f), i = v?.flight?.instruments, st = v?.flight?.state;
      if (!i || i.altitude == null || !st?.gear || st.is_landed) return null;
      const up = st.gear === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED' || st.gear === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING';
      return up && i.speed < 30 ? i.radar_altitude : null;
    },
  },
  {
    id: 'boost', name: 'Boost critical', where: 'ship', kind: 'flag', level: 'caution', unit: '', margin: 0, defaults: { enabled: false },
    help: 'Afterburner reserves are nearly gone.', label: 'BOOST', read: (f) => veh(f)?.flight?.instruments?.boost?.critical ?? null,
  },
  {
    id: 'health', name: 'Health', where: 'you', kind: 'below', unit: '%', margin: 5, defaults: { enabled: true, a: 50, b: 25 },
    help: 'Your character\'s health.', label: 'HEALTH', read: (f) => pctOf(f.actor?.vitals?.health),
  },
  {
    id: 'oxygen', name: 'Oxygen', where: 'you', kind: 'below', unit: '%', margin: 5, defaults: { enabled: true, a: 25, b: 10 },
    help: 'Suit oxygen.', label: 'O2', read: (f) => pctOf(f.actor?.vitals?.oxygen),
  },
  {
    id: 'temp', name: 'Body temperature', where: 'you', kind: 'range', level: 'caution', unit: '°C', margin: 0.3, defaults: { enabled: true, a: 35.5, b: 38.5 },
    help: 'Caution when your temperature leaves this range.', label: 'TEMP', read: (f) => f.actor?.vitals?.body_temperature?.current ?? null,
  },
  {
    id: 'radiation', name: 'Radiation', where: 'you', kind: 'above', unit: '', margin: 0.05, defaults: { enabled: true, a: 0.2, b: 1 },
    help: 'Radiation exposure rate around you.', label: 'RAD', read: (f) => f.actor?.environment?.ambient_radiation_rate ?? null,
  },
  {
    id: 'food', name: 'Hunger or thirst', where: 'you', kind: 'below', unit: '%', margin: 5, level: 'caution', defaults: { enabled: true, a: 20 },
    help: 'Whichever is lower.', label: 'FOOD',
    read: (f) => { const v = f.actor?.vitals; const h = pctOf(v?.hunger), t = pctOf(v?.thirst); return h == null && t == null ? null : Math.min(h ?? 100, t ?? 100); },
  },
  {
    id: 'downed', name: 'Downed', where: 'you', kind: 'flag', level: 'warning', unit: '', margin: 0, defaults: { enabled: true },
    help: 'You were incapacitated. Clears when you spawn again, or after two minutes.', label: 'DOWNED',
    read: (_f, events, now) => {
      for (const e of events) {
        if (e.type === 'GAME_EVENT_TYPE_ACTOR_RESPAWN' || e.type === 'GAME_EVENT_TYPE_ACTOR_SPAWN') return false;
        if (e.type === 'GAME_EVENT_TYPE_ACTOR_DOWNED') return now - e.at < 120000;
      }
      return false;
    },
  },
  {
    id: 'crime', name: 'Crime stat', where: 'you', kind: 'above', unit: '', margin: 0, level: 'caution', defaults: { enabled: false, a: 0 },
    help: 'You have a crime stat above this.', label: 'CRIME', read: (f) => f.actor?.state?.crime_stat ?? null,
  },
];

export type AlertSettings = Record<string, AlertRuleConfig>;

export function ruleConfig(rule: AlertRule, s?: AlertSettings): AlertRuleConfig {
  return { ...rule.defaults, ...(s?.[rule.id] ?? {}) };
}

export interface Alert { id: string; level: AlertLevel; text: string }

const fmt = (v: number, unit: string) => (unit === '%' ? `${Math.round(v)}%` : unit === 'm' ? `${Math.round(v)} m` : unit === '°C' ? `${v.toFixed(1)} °C` : Number.isInteger(v) ? String(v) : v.toFixed(2));

/**
 * Level of one numeric rule given its value and the level it had last frame. A value must recover past
 * the limit by the rule's margin before the level drops, so a value sitting on a limit does not flicker.
 */
export function numericLevel(rule: AlertRule, cfg: AlertRuleConfig, v: number, prev: AlertLevel | null): AlertLevel | null {
  if (rule.kind === 'range') {
    if (cfg.a == null || cfg.b == null) return null;
    const m = prev ? rule.margin : 0;
    return v < cfg.a + m || v > cfg.b - m ? rule.level ?? 'caution' : null;
  }
  const past = (limit: number | undefined, held: boolean) => {
    if (limit == null) return false;
    const m = held ? rule.margin : 0;
    return rule.kind === 'below' ? v < limit + m : v > limit - m;
  };
  if (past(cfg.b, prev === 'warning')) return 'warning';
  if (past(cfg.a, prev != null)) return rule.level ?? 'caution';
  return null;
}

/** Evaluates every enabled rule. prev holds each rule's level from the frame before. */
export function evaluate(f: TelemetryFrame, s: AlertSettings | undefined, prev: Map<string, AlertLevel>, events: { at: number; type: string }[] = [], now = Date.now()): Alert[] {
  const out: Alert[] = [];
  for (const rule of ALERT_RULES) {
    const cfg = ruleConfig(rule, s);
    if (!cfg.enabled) continue;
    if (rule.id === 'game') {
      const ann = veh(f)?.annunciators;
      if (!ann) continue;
      for (const [k, st] of Object.entries(ann)) {
        if (major(st)) out.push({ id: `game.${k}`, level: 'warning', text: ANN_LABEL[k] ?? k.toUpperCase() });
        else if (minor(st)) out.push({ id: `game.${k}`, level: 'caution', text: ANN_LABEL[k] ?? k.toUpperCase() });
      }
      continue;
    }
    const v = rule.read(f, events, now);
    if (v == null || v === false) continue;
    if (v === true) { out.push({ id: rule.id, level: rule.level ?? 'caution', text: rule.label }); continue; }
    const level = numericLevel(rule, cfg, v, prev.get(rule.id) ?? null);
    if (level) out.push({ id: rule.id, level, text: `${rule.label} ${fmt(v, rule.unit)}` });
  }
  return out;
}

export interface CapView { lit: boolean; flash: boolean; count: number; first?: string }
export interface AlertsView { caution: CapView; warning: CapView; list: Alert[] }

/** Tracks alerts across frames: which are new (flashing) and which the player has acknowledged. */
export class AlertTracker {
  private prev = new Map<string, AlertLevel>();
  private unacked = new Set<string>();
  list: Alert[] = [];

  update(f: TelemetryFrame, s: AlertSettings | undefined, events: { at: number; type: string }[] = [], now = Date.now()): void {
    this.list = evaluate(f, s, this.prev, events, now);
    const next = new Map(this.list.map((a) => [a.id, a.level] as [string, AlertLevel]));
    for (const a of this.list) {
      const was = this.prev.get(a.id);
      // a new alert, or one that got worse, flashes again
      if (!was || (was === 'caution' && a.level === 'warning')) this.unacked.add(`${a.level}:${a.id}`);
    }
    for (const key of [...this.unacked]) {
      const [level, id] = key.split(/:(.*)/s);
      if (next.get(id) !== level) this.unacked.delete(key);
    }
    this.prev = next;
  }

  ack(level: AlertLevel): void {
    for (const key of [...this.unacked]) if (key.startsWith(`${level}:`)) this.unacked.delete(key);
  }

  view(): AlertsView {
    const cap = (level: AlertLevel): CapView => {
      const items = this.list.filter((a) => a.level === level);
      return { lit: items.length > 0, flash: [...this.unacked].some((k) => k.startsWith(`${level}:`)), count: items.length, first: items[0]?.text };
    };
    const order = (a: Alert) => (a.level === 'warning' ? 0 : 1);
    return { caution: cap('caution'), warning: cap('warning'), list: [...this.list].sort((a, b) => order(a) - order(b)) };
  }
}
