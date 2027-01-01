import type { BlockModel, Tone } from './blocks';
import { clock, int } from './format';

// The blocks for TalonScale Sync, a separate app that records missions and blueprints and sends them to talonscale.org
// when the player says so. This app only shows what it says and passes taps on. It never holds the site key, and there is
// no command that sends anything.

// ---------- the link, copied from talonscale-sync (src/shared/link.ts and session.ts there) ----------

export const SYNC_FOLDER = 'TalonScale Sync', SYNC_FILE = 'link.json';

export interface SyncPlan {
  id: number;
  factionId: number;
  faction: string;
  title: string;
  /** the rank the player is at now */
  now: string;
  rep: number;
  goal: number;
  done: boolean;
  missions: { ref: string; title: string; sub: string; left: number }[];
  ranks: { name: string; min: number; reached: boolean }[];
}
export interface SyncState {
  /** recording = the game is running; waiting = it isn't; nolog = no Game.log in the folder chosen there */
  status: 'recording' | 'paused' | 'waiting' | 'nolog';
  missions: number;
  blueprints: number;
  /** rows that would go with the next send */
  unsent: number;
  /** rows that need a pick first */
  picks: number;
  last: { text: string; note: string; at: number } | null;
  canAdd: boolean;
  canUndo: boolean;
  plan: SyncPlan | null;
  plans: { id: number; title: string; now: string; rep: number; goal: number }[];
  problem?: string;
}
export type SyncCommand =
  | { type: 'run'; ref: string }
  | { type: 'rank'; faction: number; rep: number }
  | { type: 'plan'; id: number }
  | { type: 'undo' }
  | { type: 'review' };

// ---------- the blocks ----------

/** What the player last opened on one rank plan block. Page unset = the page with the rank they are at. */
export interface SyncUi { view: 'plan' | 'swap' | 'rank'; page?: number }

export interface SyncRow {
  title: string;
  sub: string;
  /** in front of the row: runs to go */
  lead?: string;
  /** at the end: a reading, or the word on its button */
  end: string;
  act?: string;
  /** what the button is for, for screen readers */
  aria?: string;
  on?: boolean;
  tone?: Tone;
  /** the whole row is the button */
  whole?: boolean;
}
export interface SyncPanel {
  title?: string;
  sub?: string;
  value?: string;
  /** 0..100 */
  pct?: number;
  rows?: SyncRow[];
  /** shown instead of rows */
  message?: string;
  /** arrows through the rows */
  pages?: { at: number; of: number; prev?: string; next?: string };
  buttons: { label: string; act: string; off?: boolean; main?: boolean }[];
  stats?: { value: string; label: string }[];
  lines?: { text: string; tone?: Tone; strong?: boolean }[];
}

const NOT_RUNNING = 'TalonScale Sync is not running. Start it on this PC to see your plans and session here.';
const STATUS: Record<SyncState['status'], [string, Tone]> = { recording: ['RECORDING', 'ok'], paused: ['PAUSED', 'warn'], waiting: ['GAME CLOSED', 'muted'], nolog: ['NO GAME LOG', 'bad'] };

/** Fixed heights, so the number of rows that fit is known before drawing. */
export const SYNC_ROW = 72, SYNC_BUTTON = 52, SYNC_GAP = 8;
/** Rows that fit in a block h standard blocks high: what is left after the head, title, bar and buttons. */
export const syncRows = (h: number): number => Math.max(1, Math.floor((h * 200 + (h - 1) * 12 - 88 - 76 - SYNC_BUTTON - 2 * SYNC_GAP) / SYNC_ROW));

function paged(rows: SyncRow[], view: SyncUi['view'], wanted: number, per: number): Pick<SyncPanel, 'rows' | 'pages'> {
  const of = Math.max(1, Math.ceil(rows.length / per)), at = Math.max(0, Math.min(wanted, of - 1));
  return {
    rows: rows.slice(at * per, (at + 1) * per),
    ...(of > 1 ? { pages: { at: at + 1, of, ...(at > 0 ? { prev: `sync:view:${view}:${at - 1}` } : {}), ...(at < of - 1 ? { next: `sync:view:${view}:${at + 1}` } : {}) } } : {}),
  };
}

const empty = (label: string, message: string, tag: string): BlockModel => ({ kind: 'sync', label, tag, tagTone: 'warn', sync: { message, buttons: [] } });

export function planModel(s: SyncState | null | undefined, ui: SyncUi | undefined, per: number): BlockModel {
  const label = 'Rank plan';
  if (!s) return empty(label, NOT_RUNNING, 'NOT LINKED');
  const p = s.plan;
  if (!p) return empty(label, s.problem ?? 'No rank plan to show.', 'NO PLAN');
  const out = (sync: SyncPanel): BlockModel => ({ kind: 'sync', label, ...(s.unsent ? { tag: `${int(s.unsent)} WAITING TO SEND`, tagTone: 'warn' as Tone } : {}), sync });
  const back = { label: 'Back', act: 'sync:view:plan:0' };
  const view = ui?.view ?? 'plan';
  if (view === 'swap') {
    const rows = s.plans.map((x): SyncRow => ({ title: x.title, sub: `Now ${x.now}`, end: `${int(x.rep)} / ${int(x.goal)}`, act: `sync:plan:${x.id}`, on: x.id === p.id, whole: true }));
    return out({ title: 'Pick a plan', sub: 'Make new ones in the Rank Tracker on talonscale.org', ...paged(rows, view, ui?.page ?? Math.floor(s.plans.findIndex((x) => x.id === p.id) / per), per), buttons: [back] });
  }
  if (view === 'rank') {
    const rows = p.ranks.map((r): SyncRow => ({
      title: r.name, sub: `${int(r.min)} rep`, end: r.reached ? 'Reached' : 'Mark reached', tone: r.reached ? 'ok' : undefined,
      ...(r.reached || !s.canAdd ? {} : { act: `sync:rank:${p.factionId}:${r.min}`, aria: `Mark ${r.name} reached` }),
      ...(!r.reached && !s.canAdd ? { end: '' } : {}),
    }));
    const next = p.ranks.findIndex((r) => !r.reached);
    return out({ title: `${p.faction}: ranks you have`, sub: 'Mark the rank you already hold', ...paged(rows, view, ui?.page ?? Math.floor((next < 0 ? rows.length - 1 : next) / per), per), buttons: [back] });
  }
  const rows = p.missions.map((m): SyncRow => ({ title: m.title, sub: m.sub, lead: `${int(m.left)}×`, end: s.canAdd ? '+1 Run' : '', ...(s.canAdd ? { act: `sync:run:${m.ref}`, aria: `+1 run of ${m.title}` } : {}) }));
  return out({
    title: p.title, sub: p.done ? 'Plan reached' : `Now ${p.now}`, value: `${int(p.rep)} / ${int(p.goal)}`, pct: p.goal > 0 ? Math.min(100, (100 * p.rep) / p.goal) : 100,
    ...(rows.length ? paged(rows, view, ui?.page ?? 0, per) : { message: p.done ? 'You reached this plan. Swap to another one.' : 'No mission that can be repeated is open to you at this rank.' }),
    buttons: [
      { label: 'Swap plan', act: 'sync:view:swap' }, { label: 'Mark rank', act: 'sync:view:rank', off: !s.canAdd }, { label: 'Undo last', act: 'sync:undo', off: !s.canUndo },
    ],
  });
}

export function sessionModel(s: SyncState | null | undefined, small: boolean): BlockModel {
  const label = 'Sync';
  if (!s) return empty(label, small ? 'TalonScale Sync is not running' : NOT_RUNNING, 'NOT LINKED');
  const [tag, tagTone] = STATUS[s.status];
  const many = (n: number, what: string) => `${what}${n === 1 ? '' : 's'}`;
  return {
    kind: 'sync', label, tag, tagTone,
    sync: {
      stats: [{ value: int(s.missions), label: many(s.missions, 'mission') }, { value: int(s.blueprints), label: many(s.blueprints, 'blueprint') }, ...(small ? [{ value: int(s.unsent), label: 'to send' }] : [])],
      ...(small ? {} : {
        lines: [
          ...(s.last ? [{ text: s.last.text, strong: true }, { text: `${s.last.note} at ${clock(s.last.at, false)}` }] : [{ text: 'Nothing recorded yet' }]),
          ...(s.picks ? [{ text: `${int(s.picks)} ${s.picks === 1 ? 'needs' : 'need'} a pick before sending`, tone: 'warn' as Tone }] : s.unsent ? [{ text: `${int(s.unsent)} waiting to send` }] : []),
        ],
      }),
      buttons: [{ label: 'Review on PC', act: 'sync:review', main: true }],
    },
  };
}

/** What a tap on a sync block does: opens one of its views, asks the app something, or both. Null when act is not one of its. */
export function syncTap(act: string): { ui?: SyncUi; command?: SyncCommand } | null {
  const view = /^sync:view:(plan|swap|rank)(?::(\d+))?$/.exec(act);
  if (view) return { ui: { view: view[1] as SyncUi['view'], ...(view[2] ? { page: Number(view[2]) } : {}) } };
  const plan = { view: 'plan' as const };
  const rank = /^sync:rank:(\d+):(\d+)$/.exec(act);
  if (rank) return { ui: plan, command: { type: 'rank', faction: Number(rank[1]), rep: Number(rank[2]) } };
  const swap = /^sync:plan:(\d+)$/.exec(act);
  if (swap) return { ui: plan, command: { type: 'plan', id: Number(swap[1]) } };
  if (act.startsWith('sync:run:')) return { command: { type: 'run', ref: act.slice(9) } };
  if (act === 'sync:undo' || act === 'sync:review') return { command: { type: act.slice(5) as 'undo' | 'review' } };
  return null;
}
