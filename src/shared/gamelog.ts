import type { BlockModel, BlockOptions, Tone } from './blocks';
import { clock, int, isNum, signed } from './format';

export type LogKind = 'accepted' | 'complete' | 'ended' | 'money' | 'blueprint' | 'item' | 'objective' | 'law';

export interface LogEntry {
  /** unix ms */
  at: number;
  kind: LogKind;
  text: string;
  /** what happened to it, or where it came from */
  note?: string;
  /** money only: the change in aUEC and the balance after it */
  amount?: number;
  balance?: number;
}

export interface LogState {
  /** off = the player has not turned the log on; missing = no Game.log in the chosen folder */
  status: 'off' | 'missing' | 'watching';
  /** oldest first */
  entries: LogEntry[];
}

// ---------- reading Game.log ----------

const LINE = /^<(\d{4}-\d\d-\d\dT[\d:.]+Z)> ?(.*)$/;
const ADDED = '<SHUDEvent_OnNotification> Added notification "';
// names can contain quotes, so the text only ends at the quote before the notification number
const NOTE_END = /^([\s\S]*)" \[\d+\] to queue\..*?MissionId: \[([^\]]*)\]/;
const END_MISSION = /<EndMission> .*?MissionId\[([^\]]+)\].*?CompletionType\[([^\]]*)\]/;
const MAX_NOTE_LINES = 12;
const MAX_ENTRIES = 1000;
const UNKNOWN = 'Unknown contract';

const tidy = (s: string) => s.replace(/<\/?EM\d*>/g, '').replace(/\s+/g, ' ').replace(/[\s:]+$/, '').trim();

/**
 * Turns the lines of Game.log into entries. The game writes each notification several times (when it is added, in a list
 * of the queue, and when it is shown and removed), so only the "Added notification" line counts.
 */
export class GameLogParser {
  readonly entries: LogEntry[] = [];
  /** goes up with every change to entries */
  revision = 0;
  private names = new Map<string, string>();
  private done = new Map<string, LogEntry>();
  private open: { at: number; text: string; lines: number } | null = null;

  line(raw: string): void {
    const m = LINE.exec(raw);
    if (!m) return;
    const rest = m[2];
    if (this.open) {
      this.open.text += `\n${rest}`;
      if (this.close() || ++this.open.lines < MAX_NOTE_LINES) return;
      this.open = null;
      return;
    }
    const i = rest.indexOf(ADDED);
    if (i >= 0) {
      this.open = { at: Date.parse(m[1]), text: rest.slice(i + ADDED.length), lines: 1 };
      this.close();
      return;
    }
    const end = END_MISSION.exec(rest);
    if (end) this.ended(Date.parse(m[1]), end[1], end[2]);
  }

  private close(): boolean {
    const { at, text } = this.open!;
    const m = NOTE_END.exec(text);
    if (!m) return false;
    this.open = null;
    this.notification(at, m[1], m[2]);
    return true;
  }

  private add(e: LogEntry): LogEntry {
    this.revision++;
    this.entries.push(e);
    if (this.entries.length > MAX_ENTRIES) this.entries.shift();
    return e;
  }

  /** The end of a contract. This is surer than the notification, which for some contracts is only the contract's name. */
  private ended(at: number, id: string, type: string): void {
    if (this.done.has(id)) return;
    const text = this.names.get(id) ?? UNKNOWN;
    this.done.set(id, this.add(type === 'Complete' ? { at, kind: 'complete', text }
      : { at, kind: 'ended', text, note: type === 'Abandon' ? 'Abandoned' : type || 'Ended' }));
  }

  private notification(at: number, raw: string, mission: string): void {
    const after = (prefix: string) => (raw.startsWith(prefix) ? tidy(raw.slice(prefix.length)) : null);
    let t: string | null;
    if ((t = after('Contract Accepted:')) !== null) {
      if (this.names.has(mission)) return;
      this.names.set(mission, t);
      this.add({ at, kind: 'accepted', text: t });
    } else if ((t = after('Contract Complete:')) !== null) {
      const known = this.done.get(mission);
      if (!known) this.done.set(mission, this.add({ at, kind: 'complete', text: t }));
      else if (known.text === UNKNOWN) { known.text = t; this.revision++; }
    } else if ((t = after('Received Blueprint:')) !== null) {
      this.add({ at, kind: 'blueprint', text: t });
    } else if ((t = after('New Objective:')) !== null) {
      this.add({ at, kind: 'objective', text: t, note: 'New' });
    } else if ((t = after('Objective Complete:')) !== null) {
      this.add({ at, kind: 'objective', text: t, note: 'Done' });
    } else if ((t = after('Objective Withdrawn:')) !== null) {
      this.add({ at, kind: 'objective', text: t, note: 'Withdrawn' });
    } else if (raw.startsWith('Fined ')) {
      this.add({ at, kind: 'law', text: tidy(raw).replace(/\d{4,}/, (n) => int(Number(n))) });
    } else if (raw.startsWith('CrimeStat ')) {
      this.add({ at, kind: 'law', text: tidy(raw) });
    } else {
      const award = /^([^\n]*)\nYou(?: have|'ve) been awarded:([\s\S]*)$/.exec(raw);
      if (award) this.add({ at, kind: 'item', text: tidy(award[2]), note: tidy(award[1]) });
    }
  }
}

// ---------- aUEC, from telemetry ----------

export function moneyEntry(at: number, amount: number, balance: number): LogEntry {
  return { at, kind: 'money', text: `${signed(amount)} aUEC`, amount, balance };
}

/** The log has no amounts for payouts or purchases, so money comes from changes in the wallet balance that telemetry sends. */
export class WalletWatch {
  private last: number | null = null;
  private player: string | undefined;

  update(balance: number | null | undefined, at: number, player?: string): LogEntry | null {
    // the balance reads 0 while the game loads; keep the last real one
    if (!isNum(balance) || balance <= 0) return null;
    const last = player === this.player ? this.last : null;
    this.last = balance;
    this.player = player;
    return last === null || last === balance ? null : moneyEntry(at, balance - last, balance);
  }

  /** Forget the balance: the next one may belong to another session. */
  reset(): void { this.last = null; }
}

export const mergeEntries = (a: LogEntry[], b: LogEntry[]): LogEntry[] => [...a, ...b].sort((x, y) => x.at - y.at);

// ---------- the block ----------

export type LogTab = 'all' | Exclude<LogKind, 'ended'>;

export const LOG_TABS: { id: LogTab; label: string; name: string; empty: string }[] = [
  { id: 'all', label: 'All', name: 'Everything', empty: 'Nothing logged yet' },
  { id: 'accepted', label: 'Accepted', name: 'Missions accepted', empty: 'No missions accepted yet' },
  { id: 'complete', label: 'Complete', name: 'Missions complete', empty: 'No missions completed yet' },
  { id: 'money', label: 'aUEC', name: 'aUEC in and out', empty: 'No change in your balance yet' },
  { id: 'blueprint', label: 'Blueprints', name: 'Blueprints received', empty: 'No blueprints yet' },
  { id: 'item', label: 'Items', name: 'Items awarded', empty: 'No items awarded yet' },
  { id: 'objective', label: 'Objectives', name: 'Objectives', empty: 'No objectives yet' },
  { id: 'law', label: 'Law', name: 'Fines and CrimeStat', empty: 'No fines or crimes' },
];

const KIND: Record<LogKind, [label: string, tone?: Tone]> = {
  accepted: ['Accepted'], complete: ['Complete', 'ok'], ended: ['Ended', 'warn'], money: ['aUEC'], blueprint: ['Blueprint'],
  item: ['Item'], objective: ['Objective', 'muted'], law: ['Law', 'bad'],
};

/** What the player last tapped on one log block. */
export interface LogUi { tab: LogTab; page: number }

export interface LogPanel {
  tabs: { id: LogTab; label: string; count: number; active: boolean }[];
  rows: { time: string; kind?: string; text: string; note?: string; tone?: Tone }[];
  /** shown instead of rows */
  empty?: string;
  /** 0 = the newest lines */
  page: number;
  from: number;
  to: number;
  of: number;
  newer: boolean;
  older: boolean;
  /** aUEC tab: money in and out */
  total?: { up: string; down: string };
}

const inTab = (e: LogEntry, tab: LogTab) => tab === 'all' || e.kind === tab;

/** Payouts arrive with the end of the contract, give or take how often the log is read. */
const PAYOUT_MS = 10_000;
function payoutFor(e: LogEntry, all: LogEntry[]): string | undefined {
  if ((e.amount ?? 0) <= 0) return undefined;
  let best: LogEntry | undefined;
  for (const c of all) {
    const gap = Math.abs(c.at - e.at);
    if (c.kind === 'complete' && gap <= PAYOUT_MS && (!best || gap < Math.abs(best.at - e.at))) best = c;
  }
  return best?.text;
}

export function shownTabs(opts: BlockOptions): typeof LOG_TABS {
  const own = LOG_TABS.filter((t) => opts.tabs?.includes(t.id));
  return own.length ? own : LOG_TABS;
}

export function logModel(log: LogState | undefined, opts: BlockOptions, ui: LogUi | undefined, perPage: number): BlockModel {
  const { status, entries } = log ?? { status: 'off' as const, entries: [] };
  const tabs = shownTabs(opts);
  const tab = tabs.find((t) => t.id === ui?.tab) ?? tabs[0];
  const list = entries.filter((e) => inTab(e, tab.id)).reverse();
  const page = Math.max(0, Math.min(ui?.page ?? 0, Math.ceil(list.length / perPage) - 1));
  const start = page * perPage;
  const rows = list.slice(start, start + perPage).map((e) => {
    const [kind, tone] = KIND[e.kind];
    return {
      time: clock(e.at, false), ...(tab.id === 'all' ? { kind } : {}), text: e.text, note: e.kind === 'money' ? payoutFor(e, entries) : e.note,
      tone: e.kind === 'money' ? ((e.amount ?? 0) > 0 ? 'ok' : 'bad') as Tone : tone,
    };
  });
  const sum = (sign: 1 | -1) => list.reduce((n, e) => n + (Math.sign(e.amount ?? 0) === sign ? e.amount! : 0), 0);
  // money comes from telemetry, so its tab works without the log
  const empty = list.length ? undefined
    : tab.id === 'money' || status === 'watching' ? tab.empty
    : status === 'off' ? 'The game log is off. Turn it on in the designer.' : 'No Game.log found. Check the game folder in the designer.';
  return {
    kind: 'log', label: 'Log', icon: 'starmap',
    ...(status === 'watching' ? {} : { tag: status === 'off' ? 'LOG OFF' : 'NO LOG', tagTone: 'warn' as Tone }),
    log: {
      tabs: tabs.map((t) => ({ id: t.id, label: t.label, count: entries.filter((e) => inTab(e, t.id)).length, active: t === tab })),
      rows, empty, page, from: list.length ? start + 1 : 0, to: start + rows.length, of: list.length, newer: page > 0, older: start + perPage < list.length,
      ...(tab.id === 'money' ? { total: { up: signed(sum(1)), down: int(sum(-1)) } } : {}),
    },
  };
}

/** How many lines fit in a block of w×h standard blocks (200 px each): tabs and footer take a fixed height. */
export const LOG_ROW = 34;
export const logTabRows = (w: number, tabs: number): number => Math.ceil(tabs / logTabCols(w, tabs));
export const logTabCols = (w: number, tabs: number): number => Math.min(tabs, w >= 4 ? 8 : 4);
export function logPerPage(w: number, h: number, opts: BlockOptions): number {
  const px = h * 200 + (h - 1) * 12;
  const tabs = shownTabs(opts).length;
  return Math.max(1, Math.floor((px - 40 - (tabs > 1 ? logTabRows(w, tabs) * 48 : 0) - 70) / LOG_ROW));
}

/** Turns the data-act of a log block's touch zone into its next state; null when it is not one. */
export function logTap(act: string): LogUi | null {
  if (act.startsWith('log:tab:')) return { tab: act.slice(8) as LogTab, page: 0 };
  const m = /^log:(newer|older):(\w+):(\d+)$/.exec(act);
  if (!m) return null;
  return { tab: m[2] as LogTab, page: Math.max(0, Number(m[3]) + (m[1] === 'older' ? 1 : -1)) };
}
