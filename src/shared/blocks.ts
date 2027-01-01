import type { AlertsView } from './alerts';
import type { ControlState } from './control';
import type { AnnunciatorState, Availability, LinkState, TelemetryFrame, VehicleState } from './frame';
import type { LightState, Palette } from './lights';
import { planModel, sessionModel, syncRows, type SyncPanel, type SyncState, type SyncUi } from './sync';
import { logModel, logPerPage, type LogPanel, type LogState, type LogTab, type LogUi } from './gamelog';
import {
  DASH, bits, clock, compassPoint, distance, duration, enumLabel, fixed, gaugePct, int, isNum, pct, signed,
} from './format';

/** What a block shows, independent of theme. The renderer turns this into HTML. */
export type Kind = 'digits' | 'bar' | 'ring' | 'arc' | 'tape' | 'compass' | 'zero' | 'toggle' | 'chips' | 'faces' | 'list' | 'text' | 'spark' | 'holo'
  | 'button' | 'master' | 'panel' | 'selector' | 'alerts' | 'pagekey' | 'log' | 'instruments' | 'bank' | 'sync';
export type Tone = 'ok' | 'warn' | 'bad' | 'muted' | undefined;
export type ChipState = 'on' | 'off' | 'warn' | 'bad';

export interface BlockModel {
  kind: Kind;
  label: string;
  icon?: string;
  value?: string;
  unit?: string;
  sub?: string;
  pct?: number;
  tone?: Tone;
  tag?: string;
  tagTone?: Tone;
  /** colour family for the Tiles theme border */
  group?: 'ship' | 'pilot' | 'action';
  ticks?: string[];
  deg?: number;
  zero?: number;
  lo?: string;
  hi?: string;
  state?: 'on' | 'off';
  items?: { label: string; icon?: string; state: ChipState; flash?: boolean }[];
  cols?: number;
  chipH?: number;
  rows?: [string, string, Tone?][];
  lines?: string[];
  points?: string;
  /** shield faces, 0..100, in the API's order: Front, Back, Left, Right (1, 2 or 4 entries) */
  faces?: number[];
  hull?: number;
  /** ship class name, for the hologram image lookup */
  ship?: string;
  /** no data for this block right now (e.g. not in a ship) */
  idle?: boolean;
  /** button kind: which drawing to use (see BUTTON_LOOKS), and the lamp state */
  look?: string;
  light?: LightState;
  /** words printed on the button for its on and off positions; unset = ON and OFF */
  legend?: [on: string, off: string];
  /** button kind: the game action it sends; hold = the game wants it held to confirm */
  act?: string;
  hold?: boolean;
  /** master kind: the caps to draw */
  caps?: { level: 'caution' | 'warning'; lit: boolean; flash: boolean; count: number; first?: string }[];
  /** panel kind: lit capsules, each its own touch zone, in cols columns (3 unless set) */
  cells?: { label: string; light: LightState; act?: string; flash?: boolean; on?: boolean; warn?: LightState }[];
  /** instruments kind: heading in degrees, speed in m/s, radar altitude in m (null away from a planet) */
  instr?: { heading: number; speed: number; ralt: number | null };
  /** selector kind: the choices, each its own touch zone */
  options?: { label: string; icon?: string; act: string; active: boolean }[];
  /** log kind: tabs and the lines of the open one */
  log?: LogPanel;
  /** sync kind: the rank plan or the session in TalonScale Sync */
  sync?: SyncPanel;
}

export type Category = 'flight' | 'ship' | 'travel' | 'combat' | 'pilot' | 'game' | 'alerts' | 'actions';

export interface Ctx {
  link: LinkState;
  now: number;
  /** returns a polyline (viewBox 0 0 100 30) of recent values for key, after recording v */
  trace(key: string, v: number | null | undefined): string;
  /** recent game events, newest first */
  events: { at: number; type: string }[];
  /** master caution and warning state */
  alerts?: AlertsView;
  /** the HUD's pages and which one is showing */
  pages?: Pick<ControlState, 'page' | 'pages' | 'autoPages'>;
  /** what the game log and the wallet recorded */
  log?: LogState;
  /** the tab and page open on the log block being drawn */
  logUi?: LogUi;
  /** what TalonScale Sync says; null while it isn't running */
  sync?: SyncState | null;
  /** the view open on the rank plan block being drawn */
  syncUi?: SyncUi;
}

/** Grid cells along each side of a standard block. The smallest buttons are one cell. */
export const FULL = 2;

export interface BlockView {
  id: string;
  name: string;
  w: number;
  h: number;
  render(f: TelemetryFrame, c: Ctx, opts: BlockOptions): BlockModel;
}

export interface BlockOptions {
  /** TriggerGameAction id for action blocks */
  action?: string;
  label?: string;
  icon?: string;
  holdMs?: number;
  /** wording for on and off, see WORDS; unset = the usual words for the action */
  words?: WordsId;
  /** button drawing for action blocks, or 'space' for the master caution caps */
  look?: string;
  /** this block's own light colours, laid over the global palette */
  lights?: Partial<Palette>;
  /** log block: which tabs to show; unset = all */
  tabs?: LogTab[];
  /** page button: the id of the page it opens */
  page?: string;
}

export interface BlockDef {
  id: string;
  name: string;
  category: Category;
  /** telemetry field(s) this block reads, shown in the designer */
  field: string;
  views: BlockView[];
  /** true for blocks that send a game action when tapped */
  action?: boolean;
  /** true for blocks with their own touch zones (data-act / data-ack in the drawing) */
  zones?: boolean;
}

// ---------- helpers ----------

const veh = (f: TelemetryFrame): VehicleState | null => f.vehicle?.state ?? null;
const inst = (f: TelemetryFrame) => veh(f)?.flight?.instruments ?? null;
const NO_SHIP = 'no ship';

function idle(label: string, kind: Kind, extra: Partial<BlockModel> = {}): BlockModel {
  return { kind, label, value: DASH, sub: NO_SHIP, tone: 'muted', idle: true, ...extra };
}

/** A view sized in standard blocks; w and h may be halves, for small buttons. */
const v = (id: string, name: string, w: number, h: number, render: BlockView['render']): BlockView => ({ id, name, w: w * FULL, h: h * FULL, render });

const on = (a: Availability | null | undefined): ChipState => (a?.enabled === false ? 'off' : a?.active ? 'on' : 'off');

function lamp(s: AnnunciatorState | undefined): { state: ChipState; flash: boolean } {
  switch (s) {
    case 'ANNUNCIATOR_STATE_MINOR_FLASHING': return { state: 'warn', flash: true };
    case 'ANNUNCIATOR_STATE_MINOR_ON': return { state: 'warn', flash: false };
    case 'ANNUNCIATOR_STATE_MAJOR_FLASHING': return { state: 'bad', flash: true };
    case 'ANNUNCIATOR_STATE_MAJOR_ON': return { state: 'bad', flash: false };
    default: return { state: 'off', flash: false };
  }
}

const levelTone = (p: number, warnBelow = 30, badBelow = 15): Tone => (p < badBelow ? 'bad' : p < warnBelow ? 'warn' : undefined);

function deployed(s: string | null | undefined): { on: boolean; text: string } {
  const t = enumLabel(s, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_');
  return { on: s === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' || s === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING', text: t.toUpperCase() };
}

/** Seven labelled ticks around v, step apart, for the tape views. */
function ticks(center: number, step: number, fmt: (n: number) => string): string[] {
  const base = Math.round(center / step) * step;
  return [-3, -2, -1, 0, 1, 2, 3].map((i) => fmt(base + i * step));
}

function headingTicks(h: number): string[] {
  return ticks(h, 15, (n) => {
    const d = ((n % 360) + 360) % 360;
    return d % 90 === 0 ? compassPoint(d) : String(d);
  });
}

const MODE_LABEL: Record<string, string> = {
  VEHICLE_MASTER_MODE_NAVIGATION: 'NAV', VEHICLE_MASTER_MODE_SCM: 'SCM', VEHICLE_MASTER_MODE_STEALTH: 'STEALTH',
};

const OPERATOR_MODES: [string, string, string][] = [
  ['ACTOR_OPERATOR_MODE_FLIGHT', 'FLIGHT', 'm_flight'], ['ACTOR_OPERATOR_MODE_COMBAT', 'GUNS', 'm_guns'],
  ['ACTOR_OPERATOR_MODE_MISSILE', 'MISSILE', 'm_missile'], ['ACTOR_OPERATOR_MODE_SCANNING', 'SCAN', 'm_scan'],
  ['ACTOR_OPERATOR_MODE_MINING', 'MINING', 'm_mining'], ['ACTOR_OPERATOR_MODE_SALVAGE', 'SALVAGE', 'm_salvage'],
  ['ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION', 'QT NAV', 'm_qnav'], ['ACTOR_OPERATOR_MODE_REFUEL', 'REFUEL', 'm_refuel'],
];

const QT_LABEL: Record<string, string> = {
  QUANTUM_TRAVEL_STATE_OFF: 'Off', QUANTUM_TRAVEL_STATE_IDLE: 'Idle', QUANTUM_TRAVEL_STATE_ALIGNING: 'Aligning',
  QUANTUM_TRAVEL_STATE_TRAVELING: 'Traveling', QUANTUM_TRAVEL_STATE_COOLDOWN: 'Cooldown',
};

const EVENT_LABEL: Record<string, [string, Tone?]> = {
  GAME_EVENT_TYPE_ACTOR_SPAWN: ['Spawned'], GAME_EVENT_TYPE_ACTOR_DEAD: ['Died', 'bad'],
  GAME_EVENT_TYPE_ACTOR_ENTER_SEAT: ['Entered seat'], GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT: ['Left seat'],
  GAME_EVENT_TYPE_ACTOR_RESPAWN: ['Respawned'], GAME_EVENT_TYPE_ACTOR_DOWNED: ['Downed', 'bad'],
};

const INTOX = ['Sober', 'Mild', 'Intoxicated', 'Overdosed'];

// ---------- the catalogue ----------

export const BLOCKS: BlockDef[] = [
  // ----- Flight -----
  {
    id: 'speed', name: 'Speed', category: 'flight', field: 'vehicle.state.flight.instruments.speed',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('Speed', 'digits', { icon: 'm_flight' });
        return { kind: 'digits', label: 'Speed', icon: 'm_flight', value: int(i.speed), unit: 'm/s', sub: MODE_LABEL[veh(f)?.master_mode?.mode ?? ''] ?? '' };
      }),
      v('tape', 'Tape', 2, 1, (f) => {
        const i = inst(f); if (!i) return idle('Speed', 'tape', { ticks: [] });
        return { kind: 'tape', label: 'Speed', value: int(i.speed), unit: 'm/s', ticks: ticks(i.speed, 25, (n) => int(Math.max(0, n))) };
      }),
      v('arc', 'Arc', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('Speed', 'arc', { sub: 'm/s' });
        return { kind: 'arc', label: 'Speed', value: int(i.speed), sub: 'm/s', pct: Math.min(100, (i.speed / 1250) * 100) };
      }),
    ],
  },
  {
    id: 'heading', name: 'Heading', category: 'flight', field: 'instruments.heading',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('Heading', 'digits');
        return { kind: 'digits', label: 'Heading', value: `${int(i.heading)}°`, sub: compassPoint(i.heading) };
      }),
      v('tape', 'Tape', 2, 1, (f) => {
        const i = inst(f); if (!i) return idle('Heading', 'tape', { ticks: [] });
        return { kind: 'tape', label: 'Heading', value: `${int(i.heading)}°`, ticks: headingTicks(i.heading) };
      }),
      v('compass', 'Compass', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('Heading', 'compass', { deg: 0 });
        return { kind: 'compass', label: 'Heading', value: `${int(i.heading)}°`, deg: i.heading };
      }),
    ],
  },
  {
    id: 'altitude', name: 'Altitude (sea level)', category: 'flight', field: 'instruments.altitude',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const a = inst(f)?.altitude; if (!isNum(a)) return idle('Alt MSL', 'digits', { sub: inst(f) ? 'not near a planet' : NO_SHIP });
        return { kind: 'digits', label: 'Alt MSL', value: int(a), unit: 'm', sub: 'sea level' };
      }),
      v('tape', 'Tape', 2, 1, (f) => {
        const a = inst(f)?.altitude; if (!isNum(a)) return idle('Alt MSL', 'tape', { ticks: [] });
        return { kind: 'tape', label: 'Alt MSL', value: int(a), unit: 'm', ticks: ticks(a, 50, int) };
      }),
    ],
  },
  {
    id: 'radar_altitude', name: 'Radar altitude', category: 'flight', field: 'instruments.radar_altitude',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('R-Alt', 'digits');
        return { kind: 'digits', label: 'R-Alt', value: int(i.radar_altitude), unit: 'm', sub: 'above ground' };
      }),
      v('bar', 'Landing bar', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('R-Alt', 'bar', { pct: 0 });
        return { kind: 'bar', label: 'R-Alt', value: int(i.radar_altitude), unit: 'm', pct: (i.radar_altitude / 3000) * 100, sub: '0 – 3 km', tone: i.radar_altitude < 50 ? 'warn' : undefined };
      }),
    ],
  },
  {
    id: 'vsi', name: 'Vertical speed', category: 'flight', field: 'instruments.vertical_speed_indicator',
    views: [
      v('zero', 'Zero bar', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('V/S', 'zero', { zero: 0, lo: '-500', hi: '+500' });
        const z = Math.max(-100, Math.min(100, (i.vertical_speed_indicator / 500) * 100));
        return { kind: 'zero', label: 'V/S', value: signed(i.vertical_speed_indicator, 1), unit: 'm/s', zero: z, lo: '-500', hi: '+500', tone: i.vertical_speed_indicator < -150 ? 'warn' : 'ok' };
      }),
      v('digits', 'Digits', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('V/S', 'digits');
        const vs = i.vertical_speed_indicator;
        return { kind: 'digits', label: 'V/S', value: signed(vs), unit: 'm/s', sub: Math.abs(vs) < 1 ? 'level' : vs > 0 ? 'climbing' : 'descending', tone: vs < -150 ? 'warn' : vs > 1 ? 'ok' : undefined };
      }),
    ],
  },
  {
    id: 'g_meter', name: 'G-meter', category: 'flight', field: 'instruments.g_meter (current, max)',
    views: [
      v('digits', 'Digits + peak', 1, 1, (f) => {
        const g = inst(f)?.g_meter; if (!g) return idle('G-force', 'digits', { icon: 'gsafe' });
        return { kind: 'digits', label: 'G-force', icon: 'gsafe', value: fixed(g.current, 1), unit: 'G', sub: `peak ${fixed(g.max, 1)}`, tone: g.current > 6 ? 'bad' : g.current > 4 ? 'warn' : undefined };
      }),
      v('arc', 'Arc', 1, 1, (f) => {
        const g = inst(f)?.g_meter; if (!g) return idle('G-force', 'arc', { pct: 0 });
        return { kind: 'arc', label: 'G-force', value: `${fixed(g.current, 1)}G`, sub: `peak ${fixed(g.max, 1)}`, pct: (g.current / 10) * 100 };
      }),
    ],
  },
  {
    id: 'atmo', name: 'Atmosphere', category: 'flight', field: 'instruments.atmospheric_density',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('Atmo', 'digits');
        const d = i.atmospheric_density;
        return { kind: 'digits', label: 'Atmo', value: fixed(d, 2), unit: 'kg/m³', sub: d < 0.001 ? 'vacuum' : d < 0.5 ? 'thin' : 'dense' };
      }),
      v('bar', 'Bar', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('Atmo', 'bar', { pct: 0 });
        return { kind: 'bar', label: 'Atmo', value: fixed(i.atmospheric_density, 2), unit: 'kg/m³', pct: (i.atmospheric_density / 1.225) * 100 };
      }),
    ],
  },
  {
    id: 'boost', name: 'Boost', category: 'flight', field: 'instruments.boost (reserves, engaged, critical)',
    views: [
      v('ring', 'Ring', 1, 1, (f) => {
        const b = inst(f)?.boost; if (!b) return idle('Boost', 'ring', { pct: 0 });
        const p = pct(b.reserves);
        return { kind: 'ring', label: 'Boost', value: String(p), sub: 'reserves', pct: p, tone: b.critical ? 'bad' : undefined, tag: b.critical ? 'CRITICAL' : b.engaged ? 'BOOST' : 'READY', tagTone: b.critical ? 'bad' : 'ok' };
      }),
      v('bar', 'Bar', 1, 1, (f) => {
        const b = inst(f)?.boost; if (!b) return idle('Boost', 'bar', { pct: 0 });
        const p = pct(b.reserves);
        return { kind: 'bar', label: 'Boost', value: String(p), unit: '%', pct: p, tone: b.critical ? 'bad' : undefined, tag: b.critical ? 'CRITICAL' : b.engaged ? 'BOOST' : '', tagTone: b.critical ? 'bad' : 'ok' };
      }),
    ],
  },
  {
    id: 'hydrogen', name: 'Hydrogen fuel', category: 'flight', field: 'instruments.hydrogen_fuel',
    views: [
      v('ring', 'Ring', 1, 1, (f) => {
        const i = inst(f); if (!i) return idle('Fuel', 'ring', { pct: 0, icon: 'm_refuel' });
        const p = pct(i.hydrogen_fuel);
        return { kind: 'ring', label: 'Fuel', icon: 'm_refuel', value: String(p), sub: '%', pct: p, group: 'ship', tone: levelTone(p) };
      }),
      v('bar', 'Bar', 2, 1, (f) => {
        const i = inst(f); if (!i) return idle('Hydrogen fuel', 'bar', { pct: 0, icon: 'm_refuel' });
        const p = pct(i.hydrogen_fuel);
        return { kind: 'bar', label: 'Hydrogen fuel', icon: 'm_refuel', value: String(p), unit: '%', pct: p, group: 'ship', tone: levelTone(p), tag: p < 30 ? 'LOW' : '', tagTone: 'warn' };
      }),
    ],
  },
  {
    id: 'quantum_fuel', name: 'Quantum fuel', category: 'flight', field: 'instruments.quantum_fuel',
    views: [
      v('ring', 'Ring', 1, 1, (f) => {
        const q = inst(f)?.quantum_fuel; if (!isNum(q)) return idle('QT fuel', 'ring', { pct: 0, icon: 'qdrive' });
        const p = pct(q);
        return { kind: 'ring', label: 'QT fuel', icon: 'qdrive', value: String(p), sub: '%', pct: p, group: 'ship', tone: levelTone(p) };
      }),
      v('bar', 'Bar', 2, 1, (f) => {
        const q = inst(f)?.quantum_fuel; if (!isNum(q)) return idle('Quantum fuel', 'bar', { pct: 0, icon: 'qdrive' });
        const p = pct(q);
        return { kind: 'bar', label: 'Quantum fuel', icon: 'qdrive', value: String(p), unit: '%', pct: p, group: 'ship', tone: levelTone(p), tag: p < 30 ? 'LOW' : '', tagTone: 'warn' };
      }),
    ],
  },
  {
    id: 'assists', name: 'Flight assists', category: 'flight', field: 'flight.settings (ifcs_*)',
    views: [
      v('grid', 'Toggle grid', 2, 2, (f) => {
        const s = veh(f)?.flight?.settings;
        const items: [string, string, Availability | null | undefined][] = [
          ['COUPLED', 'decouple', s?.ifcs_coupled], ['ESP', 'esp', s?.ifcs_esp], ['G-SAFE', 'gsafe', s?.ifcs_g_safe],
          ['CRUISE', 'limiter', s?.ifcs_cruise_mode], ['LIMITER', 'limiter', s?.ifcs_speed_limiter], ['PROX ASSIST', 'prox', s?.ifcs_proximity_assist],
          ['GRAV COMP', 'gravity', s?.ifcs_gravity_compensation], ['STABILITY', 'stability', s?.ifcs_stability],
          ['WIND COMP', 'prox', s?.ifcs_wind_compensation], ['IFCS CORE', 'flightready', s?.ifcs_core],
        ];
        return { kind: 'chips', label: 'Flight assists', cols: 2, chipH: 40, idle: !s, items: items.map(([label, icon, a]) => ({ label, icon, state: s ? on(a) : 'off' })) };
      }),
    ],
  },
  {
    id: 'gear', name: 'Landing gear', category: 'flight', field: 'flight.state.gear',
    views: [
      v('state', 'State', 1, 1, (f) => {
        const st = veh(f)?.flight?.state; if (!st) return idle('Gear', 'toggle', { icon: 'gear', state: 'off' });
        const d = deployed(st.gear);
        return { kind: 'toggle', label: 'Gear', icon: 'gear', state: d.on ? 'on' : 'off', value: st.gear ? d.text : 'NONE', group: d.on ? 'action' : undefined };
      }),
    ],
  },
  {
    id: 'vtol', name: 'VTOL', category: 'flight', field: 'flight.state.vtol',
    views: [
      v('state', 'State', 1, 1, (f) => {
        const st = veh(f)?.flight?.state; if (!st) return idle('VTOL', 'toggle', { icon: 'vtol', state: 'off' });
        if (!st.vtol) return { kind: 'toggle', label: 'VTOL', icon: 'vtol', state: 'off', value: 'NONE', tone: 'muted' };
        const d = deployed(st.vtol);
        return { kind: 'toggle', label: 'VTOL', icon: 'vtol', state: d.on ? 'on' : 'off', value: d.text };
      }),
    ],
  },
  {
    id: 'landed', name: 'Landed', category: 'flight', field: 'flight.state.is_landed',
    views: [
      v('text', 'Status', 1, 1, (f) => {
        const st = veh(f)?.flight?.state; if (!st) return idle('Status', 'text', { lines: [] });
        return { kind: 'text', label: 'Status', value: st.is_landed ? 'LANDED' : 'FLYING', lines: [st.is_landed ? 'on the ground' : 'not landed'] };
      }),
    ],
  },

  // ----- Ship -----
  {
    id: 'ship_name', name: 'Ship', category: 'ship', field: 'state.name, manufacturer, type',
    views: [
      v('plate', 'Name plate', 2, 1, (f) => {
        const s = veh(f); if (!s) return idle('Ship', 'text', { icon: 'ship', lines: [] });
        return { kind: 'text', label: 'Ship', icon: 'ship', value: s.name || DASH, lines: [s.manufacturer, enumLabel(s.type, 'VEHICLE_TYPE_')].filter(Boolean), group: 'ship' };
      }),
    ],
  },
  {
    id: 'hull', name: 'Hull', category: 'ship', field: 'state.health',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const h = veh(f)?.health; if (!isNum(h)) return idle('Hull', 'digits', { icon: 'ship' });
        const p = pct(h);
        return { kind: 'digits', label: 'Hull', icon: 'ship', value: String(p), unit: '%', group: 'ship', tone: levelTone(p, 60, 30) };
      }),
      v('bar', 'Bar', 2, 1, (f) => {
        const h = veh(f)?.health; if (!isNum(h)) return idle('Hull', 'bar', { pct: 0 });
        const p = pct(h);
        return { kind: 'bar', label: 'Hull', value: String(p), unit: '%', pct: p, group: 'ship', tone: levelTone(p, 60, 30) };
      }),
    ],
  },
  {
    id: 'shields', name: 'Shields', category: 'ship', field: 'state.shields (level, faces)',
    views: [
      v('ring', 'Ring', 1, 1, (f) => {
        const s = veh(f)?.shields; if (!s) return idle('Shields', 'ring', { pct: 0, icon: 'shield' });
        const p = pct(s.level);
        return { kind: 'ring', label: 'Shields', icon: 'shield', value: String(p), sub: '%', pct: p, group: 'ship', tone: levelTone(p) };
      }),
      v('faces', 'Faces', 1, 1, (f) => {
        const s = veh(f)?.shields; if (!s) return idle('Shield faces', 'faces', { faces: [] });
        return { kind: 'faces', label: 'Shield faces', faces: s.faces.map(pct), group: 'ship' };
      }),
      v('faces_lg', 'Faces · large', 2, 2, (f) => {
        const s = veh(f)?.shields; if (!s) return idle('Shield faces', 'faces', { faces: [] });
        return { kind: 'faces', label: 'Shield faces', icon: 'shield', faces: s.faces.map(pct), group: 'ship' };
      }),
      ...([['holo', 'Hologram', 2, 2], ['holo3', 'Hologram, large', 3, 3], ['holo1', 'Hologram compact', 1, 1]] as const).map(([id, name, w, h]) =>
        v(id, name, w, h, (f) => {
          const s = veh(f);
          if (!s) return idle('Shields', 'holo', { faces: [], hull: 0 });
          return {
            kind: 'holo', label: 'Shields', icon: 'shield', faces: (s.shields?.faces ?? []).map(pct), hull: isNum(s.health) ? pct(s.health) : undefined,
            value: s.shields ? String(pct(s.shields.level)) : DASH, ship: s.class_name, sub: s.name, group: 'ship',
          };
        }),
      ),
    ],
  },
  {
    id: 'power', name: 'Power', category: 'ship', field: 'state.power (9 systems)',
    views: [
      v('grid', 'Subsystems', 2, 2, (f) => {
        const p = veh(f)?.power;
        const items: [string, string, boolean | undefined][] = [
          ['POWER PLANT', 'powerplant', p?.powerplants], ['ENGINES', 'thrust', p?.engines], ['WEAPONS', 'weapons', p?.weapons],
          ['COOLERS', 'powerplant', p?.coolers], ['LIFE SUPPORT', 'oxygen', p?.life_support], ['GRAVITY', 'gravity', p?.gravity_generators],
          ['SENSORS', 'ping', p?.sensors], ['SHIELD GEN', 'shield', p?.shield_generators], ['EMITTERS', 'shield', p?.shield_emitters],
        ];
        return { kind: 'chips', label: 'Power', icon: 'power', cols: 2, chipH: 36, group: 'ship', idle: !p, items: items.map(([label, icon, x]) => ({ label, icon, state: x ? 'on' : 'off' })) };
      }),
    ],
  },
  {
    id: 'annunciators', name: 'Warning lights', category: 'ship', field: 'state.annunciators (10 lamps)',
    views: [
      v('panel', 'Annunciator panel', 2, 1, (f) => {
        const a = veh(f)?.annunciators;
        const keys = ['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit', 'misl'] as const;
        return { kind: 'chips', label: 'Warnings', cols: 5, chipH: 34, idle: !a, items: keys.map((k) => ({ label: k.toUpperCase(), ...lamp(a?.[k]) })) };
      }),
    ],
  },
  {
    id: 'master_mode', name: 'Master mode', category: 'ship', field: 'state.master_mode (mode, spooled)',
    views: [
      v('selector', 'Selector', 1, 1, (f) => {
        const m = veh(f)?.master_mode;
        const items = ([['NAV', 'nav', 'VEHICLE_MASTER_MODE_NAVIGATION'], ['SCM', 'scm', 'VEHICLE_MASTER_MODE_SCM'], ['STEALTH', 'scm', 'VEHICLE_MASTER_MODE_STEALTH']] as const)
          .map(([label, icon, mode]) => ({ label, icon, state: (m?.mode === mode ? (m.spooled ? 'on' : 'warn') : 'off') as ChipState }));
        return { kind: 'chips', label: 'Master mode', cols: 1, chipH: 40, idle: !m, items };
      }),
      v('digits', 'Digits', 1, 1, (f) => {
        const m = veh(f)?.master_mode; if (!m) return idle('Mode', 'digits', { icon: 'nav' });
        return { kind: 'digits', label: 'Mode', icon: m.mode === 'VEHICLE_MASTER_MODE_NAVIGATION' ? 'nav' : 'scm', value: MODE_LABEL[m.mode] ?? DASH, sub: m.spooled ? 'spooled' : 'spooling', tone: m.spooled ? undefined : 'warn' };
      }),
    ],
  },
  {
    id: 'lights', name: 'Lights', category: 'ship', field: 'state.lights_enabled',
    views: [
      v('state', 'State', 1, 1, (f) => {
        const s = veh(f); if (!s) return idle('Lights', 'toggle', { icon: 'lights', state: 'off' });
        return { kind: 'toggle', label: 'Lights', icon: 'lights', state: s.lights_enabled ? 'on' : 'off', value: s.lights_enabled ? 'ON' : 'OFF' };
      }),
    ],
  },
  {
    id: 'doors', name: 'Doors', category: 'ship', field: 'state.doors (open, lock)',
    views: [
      v('open', 'Open state', 1, 1, (f) => {
        const d = veh(f)?.doors; if (!d) return idle('Doors', 'toggle', { icon: 'doorclosed', state: 'off' });
        const open = d.open_state === 'DOOR_OPEN_STATE_OPENED';
        return { kind: 'toggle', label: 'Doors', icon: open ? 'dooropen' : 'doorclosed', state: open ? 'on' : 'off', value: open ? 'OPEN' : 'CLOSED' };
      }),
      v('lock', 'Lock state', 1, 1, (f) => {
        const d = veh(f)?.doors; if (!d) return idle('Lock', 'toggle', { icon: 'doorlock', state: 'off' });
        const locked = d.lock_state === 'DOOR_LOCK_STATE_LOCKED';
        return { kind: 'toggle', label: 'Lock', icon: 'doorlock', state: locked ? 'on' : 'off', value: locked ? 'LOCKED' : 'UNLOCKED', group: locked ? 'action' : undefined };
      }),
    ],
  },

  // ----- Quantum travel and location -----
  {
    id: 'qt', name: 'Quantum travel', category: 'travel', field: 'state.quantum_travel',
    views: [
      v('summary', 'Summary', 2, 1, (f) => {
        const q = veh(f)?.quantum_travel; if (!q) return idle('Quantum', 'text', { icon: 'qdrive', lines: [] });
        const [d, u] = distance(q.remaining_distance_m);
        const traveling = q.state === 'QUANTUM_TRAVEL_STATE_TRAVELING';
        return {
          kind: 'text', label: 'Quantum', icon: 'qdrive', tag: (QT_LABEL[q.state] ?? DASH).toUpperCase(), tagTone: traveling ? 'ok' : q.state === 'QUANTUM_TRAVEL_STATE_ALIGNING' ? 'warn' : 'muted',
          value: q.destination?.display_name || 'No destination',
          lines: [isNum(q.eta_seconds) ? `ETA ${duration(q.eta_seconds)} · ${d} ${u} remaining` : `Spool ${pct(q.spool_ratio)}% · calibration ${pct(q.calibration_ratio)}%`],
        };
      }),
      v('list', 'Detail list', 2, 2, (f) => {
        const q = veh(f)?.quantum_travel; if (!q) return idle('Quantum travel', 'list', { icon: 'qdrive', rows: [] });
        const [d, u] = distance(q.remaining_distance_m);
        return {
          kind: 'list', label: 'Quantum travel', icon: 'qdrive', rows: [
            ['State', QT_LABEL[q.state] ?? DASH, q.state === 'QUANTUM_TRAVEL_STATE_TRAVELING' ? 'ok' : undefined],
            ['Destination', q.destination?.display_name || DASH], ['ETA', duration(q.eta_seconds)], ['Remaining', `${d} ${u}`.trim()],
            ['Spool', `${pct(q.spool_ratio)}%`], ['Calibration', `${pct(q.calibration_ratio)}%`],
          ],
        };
      }),
    ],
  },
  {
    id: 'qt_eta', name: 'Quantum ETA', category: 'travel', field: 'quantum_travel.eta_seconds',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const q = veh(f)?.quantum_travel; if (!q) return idle('QT ETA', 'digits', { icon: 'qdrive' });
        const [d, u] = distance(q.remaining_distance_m);
        return { kind: 'digits', label: 'QT ETA', icon: 'qdrive', value: duration(q.eta_seconds), sub: isNum(q.remaining_distance_m) ? `${d} ${u} left` : 'not traveling' };
      }),
    ],
  },
  {
    id: 'qt_distance', name: 'Distance remaining', category: 'travel', field: 'quantum_travel.remaining_distance_m',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const q = veh(f)?.quantum_travel; if (!q) return idle('Remaining', 'digits');
        const [d, u] = distance(q.remaining_distance_m);
        return { kind: 'digits', label: 'Remaining', value: d, unit: u };
      }),
    ],
  },
  {
    id: 'qt_spool', name: 'Spool', category: 'travel', field: 'quantum_travel.spool_ratio',
    views: [
      v('bar', 'Bar', 1, 1, (f) => {
        const q = veh(f)?.quantum_travel; if (!q) return idle('Spool', 'bar', { pct: 0 });
        const p = pct(q.spool_ratio);
        return { kind: 'bar', label: 'Spool', value: String(p), unit: '%', pct: p, sub: p >= 100 ? 'ready' : 'spooling', tone: p >= 100 ? undefined : 'warn' };
      }),
    ],
  },
  {
    id: 'qt_calibration', name: 'Calibration', category: 'travel', field: 'quantum_travel.calibration_ratio',
    views: [
      v('bar', 'Bar', 1, 1, (f) => {
        const q = veh(f)?.quantum_travel; if (!q) return idle('Calibration', 'bar', { pct: 0 });
        const p = pct(q.calibration_ratio);
        return { kind: 'bar', label: 'Calibration', value: String(p), unit: '%', pct: p, sub: QT_LABEL[q.state]?.toLowerCase(), tone: p >= 100 ? undefined : 'warn' };
      }),
    ],
  },
  {
    id: 'location', name: 'Location', category: 'travel', field: 'actor.state.location.hierarchy',
    views: [
      v('crumb', 'Breadcrumb', 2, 1, (f) => {
        const l = f.actor?.state?.location; if (!l) return { kind: 'text', label: 'Location', icon: 'location', value: DASH, lines: [], idle: true };
        const names = l.hierarchy.map((h) => h.display_name).filter(Boolean);
        return { kind: 'text', label: 'Location', icon: 'location', value: names[names.length - 1] ?? DASH, lines: [names.join(' › '), l.jurisdiction ? `Jurisdiction: ${l.jurisdiction.display_name}` : ''].filter(Boolean) };
      }),
    ],
  },
  {
    id: 'armistice', name: 'Armistice', category: 'travel', field: 'location.armistice_zone',
    views: [
      v('state', 'State', 1, 1, (f) => {
        const l = f.actor?.state?.location; if (!l) return { kind: 'toggle', label: 'Armistice', icon: 'armistice', state: 'off', value: DASH, idle: true };
        return { kind: 'toggle', label: 'Armistice', icon: 'armistice', state: l.armistice_zone ? 'on' : 'off', value: l.armistice_zone ? 'IN ZONE' : 'OUTSIDE', group: l.armistice_zone ? 'action' : undefined };
      }),
    ],
  },
  {
    id: 'jurisdiction', name: 'Jurisdiction', category: 'travel', field: 'location.jurisdiction',
    views: [
      v('text', 'Text', 1, 1, (f) => {
        const j = f.actor?.state?.location?.jurisdiction;
        return { kind: 'text', label: 'Jurisdiction', value: j?.display_name || DASH, lines: [j ? 'local law applies' : 'none'], idle: !j };
      }),
    ],
  },

  // ----- Combat -----
  {
    id: 'preset', name: 'Weapon preset', category: 'combat', field: 'weapons.preset_name, preset_index',
    views: [
      v('text', 'Name', 1, 1, (f) => {
        const w = f.weapons; if (!w) return idle('Preset', 'text', { icon: 'm_guns', lines: [] });
        return { kind: 'text', label: 'Preset', icon: 'm_guns', value: w.preset_name || DASH, lines: [`Preset ${w.preset_index + 1}`] };
      }),
    ],
  },
  {
    id: 'weapons', name: 'Weapons', category: 'combat', field: 'weapons.weapons[]',
    views: [
      v('list', 'List', 2, 2, (f) => {
        const w = f.weapons; if (!w) return idle('Weapons', 'list', { icon: 'weapons', rows: [] });
        return {
          kind: 'list', label: 'Weapons', icon: 'weapons', rows: w.weapons.map((x) => [x.name,
            !x.contained_in_preset ? 'NOT IN PRESET' : !x.is_powered ? 'NO POWER' : x.ready_to_fire ? 'READY' : 'NOT READY',
            !x.contained_in_preset || !x.is_powered ? 'muted' : x.ready_to_fire ? 'ok' : 'warn'] as [string, string, Tone]),
        };
      }),
      v('lamps', 'Ready lamps', 2, 1, (f) => {
        const w = f.weapons; if (!w) return { kind: 'chips', label: 'Weapons', cols: 5, chipH: 40, items: [], idle: true };
        return { kind: 'chips', label: 'Weapons', cols: Math.min(6, Math.max(1, w.weapons.length)), chipH: 40, items: w.weapons.map((x, i) => ({ label: `S${i + 1}`, state: (x.ready_to_fire ? 'on' : x.is_powered && x.contained_in_preset ? 'warn' : 'off') as ChipState })) };
      }),
    ],
  },
  ...(['DECOY', 'NOISE'] as const).map((t): BlockDef => ({
    id: t === 'DECOY' ? 'decoys' : 'noise', name: t === 'DECOY' ? 'Decoys' : 'Noise', category: 'combat', field: `countermeasures[${t}].amount`,
    views: [
      v('digits', 'Count', 1, 1, (f) => {
        const label = t === 'DECOY' ? 'Decoy' : 'Noise';
        const w = f.weapons; if (!w) return idle(label, 'digits', { icon: 'cm' });
        const c = w.countermeasures.find((x) => x.type === `COUNTERMEASURE_TYPE_${t}`);
        const n = c?.amount ?? 0;
        return { kind: 'digits', label, icon: 'cm', value: c ? int(n) : DASH, sub: c ? (t === 'DECOY' ? 'flares' : 'chaff') : 'none fitted', tone: !c ? 'muted' : n === 0 ? 'bad' : n < 6 ? 'warn' : undefined };
      }),
    ],
  })),
  {
    id: 'weapon_settings', name: 'Weapon settings', category: 'combat', field: 'weapons.settings',
    views: [
      v('grid', 'Toggle grid', 2, 2, (f) => {
        const s = f.weapons?.settings;
        const items: [string, string, boolean | undefined][] = [
          ['GIMBAL LOCK', 'decouple', s?.gimbals_locked], ['PRECISION', 'm_scan', s?.precision_lines], ['STAGGERED', 'weapons', s?.staggered_fire],
          ['LAG PIPS', 'm_guns', s?.use_lag_pips], ['SINGLE PIP', 'm_guns', s?.use_single_pips], ['FADE PIPS', 'm_guns', s?.use_fading_pips],
          ['MAGNIFIED', 'm_scan', s?.magnified_ui], ['CONVERGE', 'm_guns', s?.fallback_convergence_distance],
        ];
        return { kind: 'chips', label: 'Weapon settings', cols: 2, chipH: 40, idle: !s, items: items.map(([label, icon, x]) => ({ label, icon, state: x ? 'on' : 'off' })) };
      }),
    ],
  },
  {
    id: 'turret_amp', name: 'Turret night vision', category: 'combat', field: 'turret.light_amplification',
    views: [
      v('state', 'State', 1, 1, (f) => {
        const t = f.turret; if (!t) return { kind: 'toggle', label: 'Night vis', icon: 'lights', state: 'off', value: DASH, sub: 'no turret', idle: true };
        return { kind: 'toggle', label: 'Night vis', icon: 'lights', state: t.light_amplification ? 'on' : 'off', value: t.light_amplification ? 'ON' : 'OFF' };
      }),
    ],
  },

  // ----- Pilot / on foot -----
  {
    id: 'vitals', name: 'Vitals', category: 'pilot', field: 'actor.vitals',
    views: [
      v('list', 'Summary list', 2, 2, (f) => {
        const x = f.actor?.vitals; if (!x) return { kind: 'list', label: 'Vitals', icon: 'health', rows: [], idle: true };
        const h = gaugePct(x.health), hu = gaugePct(x.hunger), th = gaugePct(x.thirst);
        return {
          kind: 'list', label: 'Vitals', icon: 'health', group: 'pilot', rows: [
            ['Health', `${h}%`, h < 50 ? 'bad' : 'ok'], ['Oxygen', `${gaugePct(x.oxygen)}%`], ['Hunger', `${hu}%`, levelTone(hu, 45, 20)],
            ['Thirst', `${th}%`, levelTone(th, 45, 20)], ['Body temp', `${fixed(x.body_temperature?.current, 1)} °C`],
            ['Heart rate', `${int(x.heart_rate)} bpm`], ['Gravity', `${fixed(x.gravity, 2)} G`], ['Pressure', `${fixed(x.pressure, 1)} atm`],
            ['Intoxication', INTOX[x.intoxication_level] ?? DASH, x.intoxication_level > 1 ? 'warn' : undefined],
          ],
        };
      }),
    ],
  },
  ...([
    ['health', 'Health', 'vitals.health', 'health', 'ring'],
    ['oxygen', 'Oxygen', 'vitals.oxygen', 'oxygen', 'bar'],
    ['hunger', 'Hunger', 'vitals.hunger', 'hunger', 'bar'],
    ['thirst', 'Thirst', 'vitals.thirst', 'thirst', 'bar'],
  ] as const).map(([id, name, field, icon, kind]): BlockDef => ({
    id, name, category: 'pilot', field,
    views: [
      v(kind, kind === 'ring' ? 'Ring' : 'Bar', 1, 1, (f) => {
        const g = f.actor?.vitals?.[id]; if (!g) return { kind, label: name, icon, pct: 0, value: DASH, idle: true };
        const p = gaugePct(g);
        const tone = id === 'health' ? (p < 30 ? 'bad' : p < 60 ? 'warn' : 'ok') : levelTone(p, 45, 20);
        return kind === 'ring'
          ? { kind, label: name, icon, value: String(p), sub: '%', pct: p, group: 'pilot', tone }
          : { kind, label: name, icon, value: String(p), unit: '%', pct: p, group: 'pilot', tone };
      }),
    ],
  })),
  {
    id: 'heart_rate', name: 'Heart rate', category: 'pilot', field: 'vitals.heart_rate',
    views: [
      v('trace', 'Trace', 2, 1, (f, c) => {
        const hr = f.actor?.vitals?.heart_rate;
        return { kind: 'spark', label: 'Heart rate', icon: 'health', value: int(hr), unit: 'bpm', sub: 'recent', points: c.trace('hr', hr), group: 'pilot', tone: isNum(hr) && hr > 150 ? 'bad' : undefined, idle: !isNum(hr) };
      }),
      v('digits', 'Digits', 1, 1, (f) => {
        const hr = f.actor?.vitals?.heart_rate;
        return { kind: 'digits', label: 'Heart rate', icon: 'health', value: int(hr), unit: 'bpm', group: 'pilot', tone: isNum(hr) && hr > 150 ? 'bad' : undefined, idle: !isNum(hr) };
      }),
    ],
  },
  {
    id: 'body_temp', name: 'Body temperature', category: 'pilot', field: 'vitals.body_temperature',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const t = f.actor?.vitals?.body_temperature?.current;
        return { kind: 'digits', label: 'Body temp', icon: 'temp', value: fixed(t, 1), unit: '°C', group: 'pilot', tone: isNum(t) && (t > 39 || t < 35) ? 'warn' : undefined, idle: !isNum(t) };
      }),
    ],
  },
  {
    id: 'environment', name: 'Environment', category: 'pilot', field: 'actor.environment',
    views: [
      v('list', 'List', 1, 1, (f) => {
        const e = f.actor?.environment; if (!e) return { kind: 'list', label: 'Outside', icon: 'helmet', rows: [], idle: true };
        return { kind: 'list', label: 'Outside', icon: 'helmet', rows: [['Temp', `${int(e.external_temperature)} °C`], ['Radiation', fixed(e.ambient_radiation_rate, 2)], ['Air', e.breathable_atmosphere ? 'Breathable' : 'Unsafe', e.breathable_atmosphere ? 'ok' : 'warn']] };
      }),
    ],
  },
  {
    id: 'radiation', name: 'Radiation', category: 'pilot', field: 'environment.ambient_radiation_rate',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const r = f.actor?.environment?.ambient_radiation_rate;
        return { kind: 'digits', label: 'Radiation', icon: 'radiation', value: fixed(r, 2), sub: 'exposure rate', tone: isNum(r) && r > 1 ? 'bad' : isNum(r) && r > 0.2 ? 'warn' : 'ok', idle: !isNum(r) };
      }),
    ],
  },
  {
    id: 'player', name: 'Player', category: 'pilot', field: 'state.player_name, seat_name, crew_role, locomotion',
    views: [
      v('card', 'Name and seat', 2, 1, (f) => {
        const s = f.actor?.state; if (!s) return { kind: 'text', label: 'Player', icon: 'helmet', value: DASH, lines: [], idle: true };
        const role = enumLabel(s.crew_role, 'ACTOR_CREW_ROLE_');
        return { kind: 'text', label: 'Player', icon: 'helmet', value: s.player_name || DASH, lines: [[role !== DASH ? role : '', s.seat_name].filter(Boolean).join(' · ') || ' ', enumLabel(s.locomotion, 'ACTOR_LOCOMOTION_STATE_')], group: 'pilot' };
      }),
    ],
  },
  {
    id: 'crimestat', name: 'CrimeStat', category: 'pilot', field: 'state.crime_stat',
    views: [
      v('digits', 'Level', 1, 1, (f) => {
        const s = f.actor?.state; if (!s) return { kind: 'digits', label: 'CrimeStat', icon: 'crime', value: DASH, idle: true };
        return { kind: 'digits', label: 'CrimeStat', icon: 'crime', value: String(s.crime_stat), sub: s.crime_stat ? 'wanted' : 'clean', tone: s.crime_stat ? (s.crime_stat > 2 ? 'bad' : 'warn') : 'ok', group: 'pilot' };
      }),
    ],
  },
  {
    id: 'wallet', name: 'Wallet', category: 'pilot', field: 'state.uec_balance',
    views: [
      v('digits', 'Balance', 2, 1, (f) => {
        const s = f.actor?.state;
        return { kind: 'digits', label: 'Balance', value: int(s?.uec_balance), unit: 'aUEC', idle: !s };
      }),
    ],
  },
  {
    id: 'operator_mode', name: 'Operator mode', category: 'pilot', field: 'state.operator_mode',
    views: [
      v('grid', 'Selector', 2, 2, (f) => {
        const m = f.actor?.state?.operator_mode;
        return { kind: 'chips', label: 'Operator mode', cols: 2, chipH: 40, idle: !m, items: OPERATOR_MODES.map(([mode, label, icon]) => ({ label, icon, state: m === mode ? 'on' : 'off' })) };
      }),
    ],
  },
  {
    id: 'contract', name: 'Contract', category: 'pilot', field: 'state.tracked_contract',
    views: [
      v('objective', 'Objective', 2, 1, (f) => {
        const d = f.actor?.state?.tracked_contract?.details;
        if (!d) return { kind: 'text', label: 'Contract', icon: 'starmap', value: 'No tracked contract', lines: [], tone: 'muted', idle: true };
        return { kind: 'text', label: 'Contract', icon: 'starmap', tag: `${d.objectives_completed} / ${d.objectives_total}`, value: d.title, lines: [d.current_objective?.text ?? '', d.giver_name].filter(Boolean), group: 'ship' };
      }),
      v('progress', 'Progress', 1, 1, (f) => {
        const d = f.actor?.state?.tracked_contract?.details;
        if (!d) return { kind: 'bar', label: 'Objectives', value: DASH, pct: 0, idle: true };
        return { kind: 'bar', label: 'Objectives', value: `${d.objectives_completed} / ${d.objectives_total}`, pct: d.objectives_total ? (d.objectives_completed / d.objectives_total) * 100 : 0, group: 'ship' };
      }),
      v('time', 'Time left', 1, 1, (f, c) => {
        const d = f.actor?.state?.tracked_contract?.details;
        const end = d?.ends_at_unix_ms;
        const now = f.header?.game_time_unix_ms || c.now;
        if (!d || !isNum(end)) return { kind: 'digits', label: 'Time left', value: DASH, sub: d ? 'no time limit' : 'no contract', idle: true };
        const left = (end - now) / 1000;
        return { kind: 'digits', label: 'Time left', value: duration(Math.max(0, left)), sub: `ends ${clock(end, false)}`, tone: left < 300 ? 'warn' : undefined, group: 'ship' };
      }),
    ],
  },

  // ----- Game, performance and network -----
  {
    id: 'game_state', name: 'Game state', category: 'game', field: 'game.state, menu_open, game_mode',
    views: [
      v('text', 'Status', 1, 1, (f) => {
        const g = f.game; if (!g) return { kind: 'text', label: 'Game', value: DASH, lines: [], idle: true };
        return { kind: 'text', label: 'Game', value: enumLabel(g.state, 'GAME_STATE_').toUpperCase(), lines: [g.game_mode, g.menu_open ? 'menu open' : 'menu closed'].filter(Boolean) };
      }),
    ],
  },
  {
    id: 'fps', name: 'Client FPS', category: 'game', field: 'game.debug.fps, frame_time_ms',
    views: [
      v('trace', 'Trace', 2, 1, (f, c) => {
        const d = f.game?.debug;
        return { kind: 'spark', label: 'Client FPS', value: int(d?.fps), unit: 'fps', sub: d ? `${fixed(d.frame_time_ms, 1)} ms` : 'debug info off', points: c.trace('fps', d?.fps), idle: !d };
      }),
      v('digits', 'Digits', 1, 1, (f) => {
        const d = f.game?.debug;
        return { kind: 'digits', label: 'FPS', value: int(d?.fps), sub: d ? `${fixed(d.frame_time_ms, 1)} ms` : 'debug info off', tone: d && d.fps < 30 ? 'warn' : undefined, idle: !d };
      }),
    ],
  },
  {
    id: 'frame_time', name: 'Frame time', category: 'game', field: 'debug.main_thread_ms, render_thread_ms, gpu_ms',
    views: [
      v('list', 'Breakdown', 2, 1, (f) => {
        const d = f.game?.debug;
        return { kind: 'list', label: 'Frame time', idle: !d, rows: d ? [['Main thread', `${fixed(d.main_thread_ms, 1)} ms`], ['Render thread', `${fixed(d.render_thread_ms, 1)} ms`], ['GPU', isNum(d.gpu_ms) ? `${fixed(d.gpu_ms, 1)} ms` : DASH]] : [] };
      }),
    ],
  },
  {
    id: 'vram', name: 'Video memory', category: 'game', field: 'debug.vram (used, budget)',
    views: [
      v('bar', 'Bar', 1, 1, (f) => {
        const m = f.game?.debug?.vram; if (!m) return { kind: 'bar', label: 'VRAM', value: DASH, pct: 0, idle: true };
        const p = m.budget_mb ? (m.used_mb / m.budget_mb) * 100 : 0;
        return { kind: 'bar', label: 'VRAM', value: fixed(m.used_mb / 1024, 1), unit: `/ ${int(m.budget_mb / 1024)} GB`, pct: p, tone: p > 95 ? 'bad' : p > 85 ? 'warn' : undefined };
      }),
    ],
  },
  {
    id: 'ping', name: 'Ping', category: 'game', field: 'debug.network.ping_ms',
    views: [
      v('trace', 'Trace', 2, 1, (f, c) => {
        const n = f.game?.debug?.network;
        return { kind: 'spark', label: 'Ping', value: int(n?.ping_ms), unit: 'ms', sub: n ? `loss ${fixed(n.packet_loss_percent, 1)}%` : 'no data', points: c.trace('ping', n?.ping_ms), idle: !n };
      }),
      v('digits', 'Digits', 1, 1, (f) => {
        const n = f.game?.debug?.network;
        return { kind: 'digits', label: 'Ping', value: int(n?.ping_ms), unit: 'ms', tone: n && n.ping_ms > 150 ? 'warn' : undefined, idle: !n };
      }),
    ],
  },
  {
    id: 'packet_loss', name: 'Packet loss', category: 'game', field: 'debug.network.packet_loss_percent',
    views: [
      v('digits', 'Digits', 1, 1, (f) => {
        const n = f.game?.debug?.network;
        return { kind: 'digits', label: 'Loss', value: fixed(n?.packet_loss_percent, 1), unit: '%', tone: n ? (n.packet_loss_percent > 2 ? 'bad' : n.packet_loss_percent > 0 ? 'warn' : 'ok') : undefined, idle: !n };
      }),
    ],
  },
  {
    id: 'bandwidth', name: 'Bandwidth', category: 'game', field: 'debug.network.bits_per_second_in/out',
    views: [
      v('list', 'In / out', 1, 1, (f) => {
        const n = f.game?.debug?.network;
        return { kind: 'list', label: 'Network', idle: !n, rows: n ? [['In', bits(n.bits_per_second_in)], ['Out', bits(n.bits_per_second_out)]] : [] };
      }),
    ],
  },
  {
    id: 'server', name: 'Server performance', category: 'game', field: 'debug.server',
    views: [
      v('digits', 'Server FPS', 1, 1, (f) => {
        const s = f.game?.debug?.server;
        return { kind: 'digits', label: 'Server', value: int(s?.fps), unit: 'fps', sub: s ? `${s.hitch_count} hitches` : 'not reported yet', tone: s && s.fps < 10 ? 'bad' : s && s.fps < 20 ? 'warn' : undefined, idle: !s };
      }),
      v('list', 'Frame times', 1, 1, (f) => {
        const s = f.game?.debug?.server;
        return { kind: 'list', label: 'Server', idle: !s, rows: s ? [['Min', `${int(s.min_frame_time_ms)} ms`], ['Max', `${int(s.max_frame_time_ms)} ms`], ['Hitches', String(s.hitch_count), s.hitch_count ? 'warn' : undefined]] : [] };
      }),
    ],
  },
  {
    id: 'shard', name: 'Shard', category: 'game', field: 'debug.shard_name, shard_id',
    views: [
      v('text', 'Name', 1, 1, (f) => {
        const d = f.game?.debug;
        return { kind: 'text', label: 'Shard', value: d?.shard_name || DASH, lines: [d?.shard_id || ''], idle: !d };
      }),
    ],
  },
  {
    id: 'universe_time', name: 'Universe time', category: 'game', field: 'debug.universe_time_unix_ms',
    views: [
      v('digits', 'Clock', 1, 1, (f) => {
        const d = f.game?.debug;
        return { kind: 'digits', label: 'UTC', value: clock(d?.universe_time_unix_ms), sub: 'universe time', idle: !d };
      }),
    ],
  },
  {
    id: 'link', name: 'Telemetry link', category: 'game', field: 'connection, header.sequence',
    views: [
      v('chips', 'Health', 1, 1, (f, c) => {
        const l = c.link;
        const ok = l.status === 'connected';
        return {
          kind: 'chips', label: 'Link', cols: 1, chipH: 40, items: [
            { label: ok ? 'CONNECTED' : l.status.toUpperCase(), state: ok ? 'on' : l.status === 'connecting' ? 'warn' : 'bad' },
            { label: `${int(l.rate ?? 0)} HZ`, state: ok && (l.rate ?? 0) >= 10 ? 'on' : ok ? 'warn' : 'off' },
            { label: `SEQ ${f.header?.sequence ?? DASH}`, state: ok ? 'on' : 'off' },
          ],
        };
      }),
    ],
  },
  {
    id: 'events', name: 'Events', category: 'game', field: 'events.events[]',
    views: [
      v('feed', 'Feed', 2, 1, (_f, c) => ({
        kind: 'list', label: 'Events', rows: c.events.slice(0, 4).map((e) => {
          const [label, tone] = EVENT_LABEL[e.type] ?? [enumLabel(e.type, 'GAME_EVENT_TYPE_')];
          return [clock(e.at, false), label, tone] as [string, string, Tone];
        }),
      })),
    ],
  },
];

// ----- Touch actions (TriggerGameAction) -----

export interface ActionPreset {
  action: string;
  label: string;
  icon: string;
  /** reads the current state from telemetry, when the game reports one */
  state?: (f: TelemetryFrame) => { on: boolean; text: string; light?: LightState } | null;
  press?: string;
  /** look the button gets when added from the library */
  look?: string;
  /** usual wording; unset = On / Off */
  words?: WordsId;
}

/** Wording a button can use: what its two positions say, and what it reports while in them. */
export const WORDS = {
  onoff: { name: 'On / Off', legend: ['ON', 'OFF'], state: ['ON', 'OFF'] },
  open: { name: 'Open / Close', legend: ['OPEN', 'CLOSE'], state: ['OPEN', 'CLOSED'] },
  lock: { name: 'Lock / Unlock', legend: ['LOCK', 'UNLOCK'], state: ['LOCKED', 'UNLOCKED'] },
  updown: { name: 'Down / Up', legend: ['DOWN', 'UP'], state: ['DOWN', 'UP'] },
} satisfies Record<string, { name: string; legend: [string, string]; state: [string, string] }>;
export type WordsId = keyof typeof WORDS;

/** The words the player picked, or undefined for the usual ones. */
const ownWords = (o: BlockOptions) => (o.words && Object.hasOwn(WORDS, o.words) ? WORDS[o.words] : undefined);

const flag = (b: boolean | undefined | null, yes = 'ON', no = 'OFF') => (b == null ? null : { on: b, text: b ? yes : no });

function gearLike(g: string | null | undefined, up = 'UP', down = 'DOWN'): { on: boolean; text: string; light: LightState } | null {
  if (!g || g === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED') return null;
  if (g.endsWith('_DEPLOYING') || g.endsWith('_RETRACTING')) return { on: g.endsWith('_DEPLOYING'), text: 'MOVING', light: 'moving' };
  const on = g.endsWith('_DEPLOYED');
  return { on, text: on ? down : up, light: on ? 'on' : 'off' };
}

export const ACTION_PRESETS: ActionPreset[] = [
  { action: 'v_toggle_landing_system', label: 'Gear', icon: 'gear', words: 'updown', state: (f) => gearLike(veh(f)?.flight?.state?.gear) },
  { action: 'v_lights', label: 'Lights', icon: 'lights', state: (f) => flag(veh(f)?.lights_enabled) },
  { action: 'v_vtol_toggle', label: 'VTOL', icon: 'vtol', state: (f) => gearLike(veh(f)?.flight?.state?.vtol, 'OFF', 'ON') },
  { action: 'v_toggle_all_doors', label: 'Doors', icon: 'dooropen', words: 'open', state: (f) => { const d = veh(f)?.doors; return d ? flag(d.open_state === 'DOOR_OPEN_STATE_OPENED', 'OPEN', 'CLOSED') : null; } },
  { action: 'v_toggle_all_doorlocks', label: 'Lock', icon: 'doorlock', words: 'lock', state: (f) => { const d = veh(f)?.doors; return d ? flag(d.lock_state === 'DOOR_LOCK_STATE_LOCKED', 'LOCKED', 'UNLOCKED') : null; } },
  { action: 'v_flightready', label: 'Flight ready', icon: 'flightready', press: 'READY' },
  { action: 'v_power_toggle', label: 'Power', icon: 'power', state: (f) => flag(veh(f)?.power?.powerplants) },
  { action: 'v_power_toggle_shields', label: 'Shields', icon: 'shield', state: (f) => flag(veh(f)?.power?.shield_generators) },
  { action: 'v_power_toggle_weapons', label: 'Weapons', icon: 'weapons', state: (f) => flag(veh(f)?.power?.weapons) },
  { action: 'v_power_toggle_thrusters', label: 'Thrusters', icon: 'thrust', state: (f) => flag(veh(f)?.power?.engines) },
  { action: 'v_master_mode_set_nav', label: 'NAV mode', icon: 'nav', state: (f) => { const m = veh(f)?.master_mode; return m ? (m.mode === 'VEHICLE_MASTER_MODE_NAVIGATION' ? { on: true, text: m.spooled ? 'ACTIVE' : 'SPOOLING', light: m.spooled ? 'on' : 'moving' } : { on: false, text: 'SET' }) : null; } },
  { action: 'v_master_mode_set_scm', label: 'SCM mode', icon: 'scm', state: (f) => { const m = veh(f)?.master_mode; return m ? (m.mode === 'VEHICLE_MASTER_MODE_SCM' ? { on: true, text: m.spooled ? 'ACTIVE' : 'SPOOLING', light: m.spooled ? 'on' : 'moving' } : { on: false, text: 'SET' }) : null; } },
  { action: 'v_ifcs_toggle_esp', label: 'ESP', icon: 'esp', state: (f) => flag(veh(f)?.flight?.settings?.ifcs_esp?.active) },
  { action: 'v_ifcs_toggle_gforce_safety', label: 'G-safe', icon: 'gsafe', state: (f) => flag(veh(f)?.flight?.settings?.ifcs_g_safe?.active) },
  { action: 'v_ifcs_vector_decoupling_toggle', label: 'Decouple', icon: 'decouple', state: (f) => { const c = veh(f)?.flight?.settings?.ifcs_coupled; return c ? { on: !c.active, text: c.active ? 'OFF' : 'ON', light: c.active ? 'off' : 'caution' } : null; } },
  { action: 'v_ifcs_speed_limiter_toggle', label: 'Limiter', icon: 'limiter', state: (f) => flag(veh(f)?.flight?.settings?.ifcs_speed_limiter?.active) },
  { action: 'v_ifcs_reset_gmeter_max', label: 'Reset G', icon: 'reset', press: 'PRESS' },
  { action: 'v_invoke_ping', label: 'Ping', icon: 'ping', press: 'PRESS' },
  { action: 'v_starmap', label: 'Starmap', icon: 'starmap', press: 'OPEN' },
  { action: 'toggleEquipHelmet', label: 'Helmet', icon: 'helmet', press: 'TOGGLE' },
  { action: 'v_eject', label: 'Eject', icon: 'helmet', press: 'HOLD', look: 'guarded' },
  { action: 'v_self_destruct', label: 'Self destruct', icon: 'reset', press: 'HOLD', look: 'holdring' },
];

/** How an action button can be drawn. All of them take their colours, edges and lettering from the block theme. */
export const BUTTON_LOOKS: { id: string; name: string; family: 'theme' | 'aircraft' | 'space' }[] = [
  { id: 'standard', name: 'Standard', family: 'theme' },
  { id: 'toggle', name: 'Toggle switch', family: 'aircraft' },
  { id: 'korry', name: 'Lit push button', family: 'aircraft' },
  { id: 'guarded', name: 'Guarded switch', family: 'aircraft' },
  { id: 'rocker', name: 'Rocker switch', family: 'aircraft' },
  { id: 'hex', name: 'Holo hex pad', family: 'space' },
  { id: 'bracket', name: 'Bracket key', family: 'space' },
  { id: 'orbit', name: 'Orbit ring', family: 'space' },
  { id: 'plate', name: 'Chamfered plate', family: 'space' },
  { id: 'capsule', name: 'Energy capsule', family: 'space' },
  { id: 'holdring', name: 'Hold ring', family: 'space' },
  { id: 'round', name: 'Round hold key', family: 'aircraft' },
];

/** Looks made for the Deep Space theme; the others were made for Cockpit. */
export const SPACE_LOOKS = new Set([...BUTTON_LOOKS.filter((l) => l.family === 'space').map((l) => l.id), 'slide', 'split', 'space']);

/** Drawings for the Wide key view. */
export const WIDE_LOOKS: { id: string; name: string }[] = [
  { id: 'bigkey', name: 'Big key' },
  { id: 'hazard', name: 'Big key, hazard frame' },
  { id: 'cover', name: 'Lift cover (for hold-to-confirm actions)' },
];

/** Drawings for the Slider view. */
export const SLIDE_LOOKS: { id: string; name: string }[] = [
  { id: 'slide', name: 'Slide to engage' },
  { id: 'eject', name: 'Slide to eject (red)' },
];

/** Actions the game wants held to confirm. Filled in by the app from the action list. */
export const HOLD_TO_CONFIRM = new Set<string>(['v_eject', 'v_self_destruct', 'v_emergency_exit', 'v_jettison_volatile_cargo']);

export function actionModel(f: TelemetryFrame, opts: BlockOptions, view = 'button'): BlockModel {
  const preset = ACTION_PRESETS.find((p) => p.action === opts.action);
  const label = opts.label || preset?.label || opts.action || 'Action';
  const icon = opts.icon || preset?.icon || 'flightready';
  const st = preset?.state?.(f) ?? null;
  const own = ownWords(opts);
  const legend = (own ?? WORDS[preset?.words ?? 'onoff']).legend;
  // spooling and moving keep their own words
  const text = !st ? own && own.legend.join(' / ') : own && st.light !== 'moving' ? own.state[st.on ? 0 : 1] : st.text;
  const look = view === 'small' || view === 'strip' ? view
    : view === 'lever' ? 'lever'
    : view === 'slide' ? (opts.look === 'eject' ? 'eject' : 'slide')
    : view === 'wide' ? (WIDE_LOOKS.some((l) => l.id === opts.look) ? opts.look : 'bigkey')
    : opts.look && opts.look !== 'standard' ? opts.look : undefined;
  const hold = !!opts.action && HOLD_TO_CONFIRM.has(opts.action);
  if (look) {
    const light: LightState = st ? st.light ?? (st.on ? 'on' : 'off') : 'off';
    return { kind: 'button', look, label, icon, light, state: st?.on ? 'on' : 'off', value: text ?? preset?.press ?? (hold ? 'HOLD' : 'PRESS'), legend, act: opts.action, hold };
  }
  if (st) return { kind: 'toggle', label, icon, state: st.on ? 'on' : 'off', value: text, group: st.on ? 'action' : undefined, act: opts.action, hold };
  return { kind: 'toggle', label, icon, state: 'off', value: text ?? preset?.press ?? 'PRESS', act: opts.action, hold };
}

BLOCKS.push({
  id: 'action', name: 'Touch action', category: 'actions', field: 'TriggerGameAction (needs Game Telemetry Actions on)', action: true,
  views: [
    v('button', 'Button', 1, 1, (f, _c, o) => actionModel(f, o, 'button')),
    v('small', 'Small', 0.5, 0.5, (f, _c, o) => actionModel(f, o, 'small')),
    v('strip', 'Strip', 1, 0.5, (f, _c, o) => actionModel(f, o, 'strip')),
    v('lever', 'Lever', 1, 2, (f, _c, o) => actionModel(f, o, 'lever')),
    v('slide', 'Slider', 2, 1, (f, _c, o) => actionModel(f, o, 'slide')),
    v('wide', 'Wide key', 2, 1, (f, _c, o) => actionModel(f, o, 'wide')),
  ],
});

const presetLight = (f: TelemetryFrame, action: string): LightState | 'none' => {
  const st = ACTION_PRESETS.find((p) => p.action === action)?.state?.(f);
  return st ? st.light ?? (st.on ? 'on' : 'off') : 'none';
};

BLOCKS.push({
  id: 'fa_panel', name: 'Flight assist panel', category: 'actions', field: 'flight.settings, flight.state.gear, doors · each capsule sends its action', zones: true,
  views: [v('panel', 'Annunciator', 2, 1, (f) => {
    const cells: [string, string][] = [['ESP', 'v_ifcs_toggle_esp'], ['G-SAFE', 'v_ifcs_toggle_gforce_safety'], ['LIMITER', 'v_ifcs_speed_limiter_toggle'], ['DCPL', 'v_ifcs_vector_decoupling_toggle'], ['GEAR', 'v_toggle_landing_system'], ['DOORS', 'v_toggle_all_doors']];
    const any = !!veh(f);
    return {
      kind: 'panel', label: 'Flight assist', icon: 'esp', idle: !any,
      cells: cells.map(([label, act]) => { const l = presetLight(f, act); return { label, act, light: l === 'none' ? 'off' : l }; }),
    };
  })],
});

BLOCKS.push({
  id: 'mode_select', name: 'Master mode selector', category: 'actions', field: 'master_mode.mode · sends v_master_mode_set_nav / _scm', zones: true,
  views: ['rotary', 'split'].map((look) => v(look, look === 'rotary' ? 'Rotary knob' : 'Split dial', 1, 1, (f) => {
    const m = veh(f)?.master_mode?.mode;
    return {
      kind: 'selector', look, label: 'Master mode', icon: 'nav', idle: !m,
      options: [
        { label: 'NAV', icon: 'nav', act: 'v_master_mode_set_nav', active: m === 'VEHICLE_MASTER_MODE_NAVIGATION' },
        { label: 'SCM', icon: 'scm', act: 'v_master_mode_set_scm', active: m === 'VEHICLE_MASTER_MODE_SCM' },
      ],
    };
  })),
});

/** Page switches work inside the app: data-act is a page command (see commandFromAct), not a game action. */
function pageTabs(c: Ctx, max: number, cols: number): BlockModel {
  const p = c.pages;
  return {
    kind: 'panel', label: 'Pages', icon: 'starmap', cols, idle: !p,
    cells: (p?.pages ?? []).slice(0, max).map((x) => ({ label: x.name, act: `page:${x.id}`, light: x.id === p!.page ? 'on' : 'off' })),
  };
}

BLOCKS.push({
  id: 'pages', name: 'Page switch', category: 'actions', field: 'HUD pages · tap to change page, no game action needed', zones: true,
  views: [
    v('steps', 'Previous / next', 1, 1, (_f, c) => ({
      kind: 'panel', label: 'Page', icon: 'starmap', cols: 1,
      cells: [
        { label: 'PREV', act: 'step:prev', light: 'off' }, { label: 'NEXT', act: 'step:next', light: 'off' },
        { label: 'AUTO', act: 'auto:toggle', light: c.pages?.autoPages ? 'on' : 'off' },
      ],
    })),
    v('tabs', 'Page list', 2, 1, (_f, c) => pageTabs(c, 6, 2)),
    v('wide', 'Page list, wide', 4, 1, (_f, c) => pageTabs(c, 12, 4)),
  ],
});

/** Icons a page button can show. log, cog and page are StellarSync's own drawings; the rest are the game's. */
export const PAGE_ICONS: [string, string][] = [
  ['page', 'Page'], ['ship', 'Ship'], ['helmet', 'On foot'], ['starmap', 'Map'], ['location', 'Location'], ['health', 'Health'],
  ['log', 'Log'], ['cog', 'Settings'], ['m_flight', 'Flight'], ['m_guns', 'Guns'], ['m_mining', 'Mining'], ['m_salvage', 'Salvage'],
  ['m_scan', 'Scanning'], ['qdrive', 'Quantum'], ['power', 'Power'], ['shield', 'Shields'], ['weapons', 'Weapons'], ['gear', 'Landing gear'],
];

const AUTO_NOTE = { ship: 'OPENS IN A SHIP', foot: 'OPENS ON FOOT' } as const;

/** One button that opens one page. The label starts as the page name and can be changed in the designer. */
function pageKey(c: Ctx, o: BlockOptions, size: string): BlockModel {
  const pages = c.pages?.pages ?? [];
  const i = pages.findIndex((p) => p.id === o.page);
  const p = pages[i];
  if (!p) return { kind: 'pagekey', look: size, label: o.page && c.pages ? 'Page gone' : 'Pick a page', icon: o.icon ?? 'page', idle: true };
  return {
    kind: 'pagekey', look: size, label: p.name, icon: o.icon ?? (p.auto === 'ship' ? 'ship' : p.auto === 'foot' ? 'helmet' : 'page'),
    act: `page:${p.id}`, light: p.id === c.pages!.page ? 'on' : 'off',
    sub: `PAGE ${i + 1} OF ${pages.length}`, tag: p.auto ? AUTO_NOTE[p.auto] : undefined,
  };
}

BLOCKS.push({
  id: 'page_button', name: 'Page button', category: 'actions', field: 'HUD pages · opens the page you pick, no game action needed', zones: true,
  views: [
    v('small', 'Small', 0.5, 0.5, (_f, c, o) => pageKey(c, o, 'small')),
    v('strip', 'Strip', 1, 0.5, (_f, c, o) => pageKey(c, o, 'strip')),
    v('square', 'Square', 1, 1, (_f, c, o) => pageKey(c, o, 'square')),
    v('wide', 'Wide', 2, 1, (_f, c, o) => pageKey(c, o, 'wide')),
    v('tall', 'Tall', 1, 2, (_f, c, o) => pageKey(c, o, 'tall')),
    v('large', 'Large', 2, 2, (_f, c, o) => pageKey(c, o, 'large')),
  ],
});

/** Systems that have separate actions for each way in the game, for the split key. state reads the matching toggle preset. */
export const SPLIT_PAIRS: { id: string; label: string; icon: string; on: string; off: string; state: string; onLight?: LightState; words?: WordsId }[] = [
  { id: 'lights', label: 'Lights', icon: 'lights', on: 'v_lights_on', off: 'v_lights_off', state: 'v_lights' },
  { id: 'vtol', label: 'VTOL', icon: 'vtol', on: 'v_vtol_on', off: 'v_vtol_off', state: 'v_vtol_toggle' },
  { id: 'decouple', label: 'Decoupled', icon: 'decouple', on: 'v_ifcs_vector_decoupling_on', off: 'v_ifcs_vector_decoupling_off', state: 'v_ifcs_vector_decoupling_toggle', onLight: 'caution' },
  { id: 'limiter', label: 'Limiter', icon: 'limiter', on: 'v_ifcs_speed_limiter_on', off: 'v_ifcs_speed_limiter_off', state: 'v_ifcs_speed_limiter_toggle' },
  { id: 'gsafe', label: 'G-safe', icon: 'gsafe', on: 'v_ifcs_gsafe_on', off: 'v_ifcs_gsafe_off', state: 'v_ifcs_toggle_gforce_safety' },
  { id: 'gear', label: 'Gear', icon: 'gear', on: 'v_deploy_landing_system', off: 'v_retract_landing_system', state: 'v_toggle_landing_system', words: 'updown' },
  { id: 'doors', label: 'Doors', icon: 'dooropen', on: 'v_open_all_doors', off: 'v_close_all_doors', state: 'v_toggle_all_doors', words: 'open' },
  { id: 'doorlocks', label: 'Door locks', icon: 'doorlock', on: 'v_lock_all_doors', off: 'v_unlock_all_doors', state: 'v_toggle_all_doorlocks', words: 'lock' },
  { id: 'ports', label: 'Port locks', icon: 'doorlock', on: 'v_lock_all_ports', off: 'v_unlock_all_ports', state: '', words: 'lock' },
  { id: 'power', label: 'Power', icon: 'power', on: 'v_power_set_on', off: 'v_power_set_off', state: 'v_power_toggle' },
  { id: 'shields', label: 'Shields', icon: 'shield', on: 'v_power_set_shields_on', off: 'v_power_set_shields_off', state: 'v_power_toggle_shields' },
  { id: 'weapons', label: 'Weapons', icon: 'weapons', on: 'v_power_set_weapons_on', off: 'v_power_set_weapons_off', state: 'v_power_toggle_weapons' },
  { id: 'thrusters', label: 'Thrusters', icon: 'thrust', on: 'v_power_set_thrusters_on', off: 'v_power_set_thrusters_off', state: 'v_power_toggle_thrusters' },
  { id: 'gravity', label: 'Gravity comp', icon: 'gravity', on: 'v_ifcs_gravity_compensation_on', off: 'v_ifcs_gravity_compensation_off', state: '' },
  { id: 'prox', label: 'Prox assist', icon: 'prox', on: 'v_ifcs_proximity_assist_on', off: 'v_ifcs_proximity_assist_off', state: '' },
];

/** The lit half follows what the ship reports; with no report (or no ship) neither half is lit. */
function splitModel(f: TelemetryFrame, o: BlockOptions): BlockModel {
  const p = SPLIT_PAIRS.find((x) => x.id === o.action) ?? SPLIT_PAIRS[0]!;
  const st = p.state ? ACTION_PRESETS.find((x) => x.action === p.state)?.state?.(f) ?? null : null;
  const moving = st?.light === 'moving';
  const [on, off] = (ownWords(o) ?? WORDS[p.words ?? 'onoff']).legend;
  return {
    kind: 'selector', look: 'onoff', label: p.label, icon: p.icon, idle: !veh(f),
    light: moving ? 'moving' : p.onLight ?? 'on',
    options: [
      { label: on, act: p.on, active: !!st && st.on && !moving },
      { label: off, act: p.off, active: !!st && !st.on && !moving },
    ],
  };
}

BLOCKS.push({
  id: 'split_key', name: 'Split key (on / off, open / close)', category: 'actions', field: 'separate game actions for on and off, or open and close · the lit half shows what the ship reports', zones: true,
  views: [
    v('split', 'Split key', 1, 1, (f, _c, o) => splitModel(f, o)),
    v('strip', 'Strip', 1, 0.5, (f, _c, o) => splitModel(f, o)),
  ],
});

BLOCKS.push({
  id: 'power_bank', name: 'Power switches', category: 'actions', field: 'state.power, annunciators pwr/thr/shld/wpn · each switch sends its power toggle', zones: true,
  views: [v('bank', 'Switch bank', 2, 1, (f) => {
    const a = veh(f)?.annunciators;
    const sw: [string, string, keyof NonNullable<typeof a>][] = [['POWER', 'v_power_toggle', 'pwr'], ['THRUST', 'v_power_toggle_thrusters', 'thr'], ['SHIELDS', 'v_power_toggle_shields', 'shld'], ['WEAPONS', 'v_power_toggle_weapons', 'wpn']];
    return {
      kind: 'bank', label: 'Power', icon: 'power', idle: !veh(f),
      cells: sw.map(([label, act, k]) => {
        const st = ACTION_PRESETS.find((x) => x.action === act)?.state?.(f) ?? null;
        const l = lamp(a?.[k]);
        return { label, act, on: !!st?.on, light: st?.on ? 'on' : 'off', warn: l.state === 'bad' ? 'warning' : l.state === 'warn' ? 'caution' : undefined, flash: l.flash };
      }),
    };
  })],
});

BLOCKS.push({
  id: 'flight_instruments', name: 'Flight instruments', category: 'flight', field: 'instruments.heading, speed, radar_altitude (radar altitude shows only near a planet)',
  views: (['stack', 'row'] as const).map((id) => v(id, id === 'stack' ? 'Stacked' : 'Row', id === 'stack' ? 2 : 3, id === 'stack' ? 2 : 1, (f) => {
    const i = inst(f);
    if (!i) return { kind: 'instruments', look: id, label: 'Flight', idle: true };
    return { kind: 'instruments', look: id, label: 'Flight', instr: { heading: i.heading, speed: i.speed, ralt: i.altitude == null ? null : i.radar_altitude } };
  })),
});

BLOCKS.push({
  id: 'master', name: 'Master caution and warning', category: 'alerts', field: 'alert rules (set them under General › Alerts) · tap to acknowledge', zones: true,
  views: [
    v('pair', 'Both caps', 2, 1, (_f, c, o) => masterModel(c, ['warning', 'caution'], o)),
    v('caution', 'Caution', 1, 1, (_f, c, o) => masterModel(c, ['caution'], o)),
    v('warning', 'Warning', 1, 1, (_f, c, o) => masterModel(c, ['warning'], o)),
    v('stack', 'Stacked', 1, 2, (_f, c, o) => masterModel(c, ['warning', 'caution'], o)),
  ],
});

BLOCKS.push({
  id: 'alert_list', name: 'Active alerts', category: 'alerts', field: 'alert rules · newest problems first',
  views: [
    v('list', 'List', 2, 1, (_f, c) => alertList(c, 4)),
    v('tall', 'List, tall', 2, 2, (_f, c) => alertList(c, 9)),
  ],
});

const logView = (id: string, name: string, w: number, h: number): BlockView =>
  v(id, name, w, h, (_f, c, o) => logModel(c.log, o, c.logUi, logPerPage(w, h, o)));
BLOCKS.push({
  id: 'gamelog', name: 'Log', category: 'game', field: 'Game.log and state.uec_balance · tap a tab to open it', zones: true,
  views: [logView('panel', 'Panel', 3, 2), logView('wide', 'Wide', 4, 2), logView('tall', 'Tall', 2, 3), logView('full', 'Large', 4, 3)],
});

const planBlock = (id: string, name: string, w: number, h: number): BlockView =>
  v(id, name, w, h, (_f, c) => planModel(c.sync, c.syncUi, syncRows(h)));
BLOCKS.push({
  id: 'rank_plan', name: 'Rank plan', category: 'game', field: 'TalonScale Sync app · your rank plan, +1 run, ranks', zones: true,
  views: [planBlock('full', 'Large', 4, 3), planBlock('wide', 'Wide', 4, 2), planBlock('panel', 'Panel', 3, 2), planBlock('tall', 'Tall', 2, 3)],
}, {
  id: 'sync_session', name: 'Sync', category: 'game', field: 'TalonScale Sync app · what this session recorded', zones: true,
  views: [v('panel', 'Panel', 2, 2, (_f, c) => sessionModel(c.sync, false)), v('small', 'Small', 2, 1, (_f, c) => sessionModel(c.sync, true))],
});
/** Blocks that need the link to TalonScale Sync. */
export const SYNC_BLOCKS = new Set(['rank_plan', 'sync_session']);

function masterModel(c: Ctx, levels: ('caution' | 'warning')[], o: BlockOptions): BlockModel {
  const a = c.alerts;
  return {
    kind: 'master', label: 'Master', look: o.look === 'space' ? 'space' : 'aircraft',
    caps: levels.map((level) => ({ level, lit: !!a?.[level].lit, flash: !!a?.[level].flash, count: a?.[level].count ?? 0, first: a?.[level].first })),
  };
}

function alertList(c: Ctx, max: number): BlockModel {
  const list = c.alerts?.list ?? [];
  return {
    kind: 'alerts', label: 'Alerts', icon: 'prox', tag: list.length ? String(list.length) : 'ALL CLEAR', tagTone: list.length ? 'warn' : 'ok',
    cells: list.slice(0, max).map((x) => ({ label: x.text, light: x.level })),
  };
}

export const CATEGORY_LABEL: Record<Category, string> = {
  flight: 'Flight', ship: 'Ship', travel: 'Quantum and location', combat: 'Weapons', pilot: 'Pilot and on foot', game: 'Game and network',
  alerts: 'Master caution', actions: 'Touch actions',
};

export function findView(blockId: string, viewId: string): { def: BlockDef; view: BlockView } | null {
  const def = BLOCKS.find((b) => b.id === blockId);
  const view = def?.views.find((x) => x.id === viewId);
  return def && view ? { def, view } : null;
}

/** Keeps short histories for the trace (sparkline) views. */
export class Traces {
  private data = new Map<string, number[]>();
  private last = new Map<string, number>();
  constructor(private size = 60, private everyMs = 250) {}
  trace(key: string, v: number | null | undefined, now = Date.now()): string {
    let arr = this.data.get(key);
    if (!arr) this.data.set(key, (arr = []));
    if (isNum(v) && now - (this.last.get(key) ?? 0) >= this.everyMs) {
      arr.push(v);
      this.last.set(key, now);
      if (arr.length > this.size) arr.shift();
    }
    if (arr.length < 2) return '';
    const lo = Math.min(...arr), hi = Math.max(...arr);
    const span = hi - lo || 1;
    return arr.map((x, i) => `${((i / (this.size - 1)) * 100).toFixed(1)},${(27 - ((x - lo) / span) * 24).toFixed(1)}`).join(' ');
  }
}
