import { ALERT_RULES, type AlertSettings } from './alerts';
import { WORDS, findView, type BlockOptions } from './blocks';
import type { DisplayInfo } from './bridge';
import { LOG_TABS } from './gamelog';
import { GRID_VERSION, THEME_NAMES, fits, frameFits, gridFor, gridPx, newUid, reflow, starterLayouts, upgradeLayout, type Frame, type Layout, type Placed, type ThemeName } from './layout';
import { LIGHT_PRESETS, LIGHT_STATES, isHex, type LightSettings, type Palette } from './lights';
import type { Settings } from './settings';

/** The screen a setup is made for. It does not have to be connected. */
export interface ScreenSize { name: string; width: number; height: number }

/** A setup is a named set of pages for one screen. */
export interface SetupInfo { id: string; name: string; screen: ScreenSize }

/** A setup that is not open. The open one's pages are in Settings itself. */
export interface Setup extends SetupInfo {
  layouts: Layout[];
  activeLayout: string;
  /** the display it was last shown on, on this PC */
  hudDisplayId: number | null;
}

/** Screens offered when they are not connected. */
export const KNOWN_SCREENS: ScreenSize[] = [
  { name: 'Xeneon Edge', width: 2560, height: 720 },
  { name: 'Full HD', width: 1920, height: 1080 },
  { name: 'QHD', width: 2560, height: 1440 },
  { name: 'Ultrawide QHD', width: 3440, height: 1440 },
  { name: '4K', width: 3840, height: 2160 },
];
export const MIN_SCREEN = 200;
export const MAX_SCREEN = 16384;

/** Windows display scaling can leave a size a pixel or two out. */
export const sameSize = (a: Pick<ScreenSize, 'width' | 'height'>, b: Pick<ScreenSize, 'width' | 'height'>) => Math.abs(a.width - b.width) <= 3 && Math.abs(a.height - b.height) <= 3;

/**
 * The connected display a setup goes on: the one picked for it, else one of the same size. Never the main display unless
 * it was picked, because the HUD would cover the designer. Undefined = the setup's screen is not connected.
 */
export function displayFor(displays: DisplayInfo[], pickedId: number | null, screen: ScreenSize): DisplayInfo | undefined {
  return displays.find((d) => d.id === pickedId) ?? displays.find((d) => !d.primary && sameSize(d, screen));
}

const screenOf = (d: DisplayInfo): ScreenSize => ({ name: d.label, width: d.width, height: d.height });

/** Gives settings from a version without setups (or a first run) one setup that holds the pages they have. */
export function ensureSetup(s: Settings, displays: DisplayInfo[]): void {
  s.otherSetups ??= [];
  if (s.setup) return;
  // what those versions put the HUD on: the picked display, else the first that is not the main one
  const d = displays.find((x) => x.id === s.hudDisplayId) ?? displays.find((x) => !x.primary) ?? displays[0];
  const g = gridFor(d.width, d.height);
  const page = s.layouts[0];
  let screen = screenOf(d);
  if (!page) s.layouts = starterLayouts(g.cols, g.rows);
  if (!page || (page.cols === g.cols && page.rows === g.rows)) s.hudDisplayId ??= d.id;
  else {
    // the pages were made for a screen that is not connected right now
    const px = gridPx(page.cols, page.rows);
    screen = KNOWN_SCREENS.find((k) => { const kg = gridFor(k.width, k.height); return kg.cols === page.cols && kg.rows === page.rows; }) ?? { name: 'Other screen', ...px };
  }
  s.setup = { id: newUid(), name: screen.name || 'My setup', screen: { ...screen } };
}

const openSetup = (s: Settings): Setup => ({ ...s.setup, layouts: s.layouts, activeLayout: s.activeLayout, hudDisplayId: s.hudDisplayId });

function open(s: Settings, to: Setup, others: Setup[]): Settings {
  const { layouts, activeLayout, hudDisplayId, ...setup } = to;
  return { ...s, setup, layouts, activeLayout: layouts.some((l) => l.id === activeLayout) ? activeLayout : layouts[0].id, hudDisplayId, otherSetups: others };
}

/** Open another setup. The one that was open is kept as it is. */
export function switchSetup(s: Settings, id: string): Settings {
  const to = s.otherSetups.find((x) => x.id === id);
  // the closed one takes the opened one's place in the list, so nothing jumps about
  return to ? open(s, to, s.otherSetups.map((x) => (x.id === id ? openSetup(s) : x))) : s;
}

/** Add a setup and open it. */
export const addSetup = (s: Settings, add: Setup): Settings => open(s, add, [...s.otherSetups, openSetup(s)]);

/** Delete the open setup and open another. The last setup cannot be deleted. */
export function deleteSetup(s: Settings): Settings {
  const [next, ...rest] = s.otherSetups;
  return next ? open(s, next, rest) : s;
}

export type SetupStart = 'ready' | 'copy' | 'blank';

/** Pages for a new setup. Page ids are kept in a copy, so page buttons and Stream Deck keys work in both. */
export function newSetup(s: Settings, name: string, screen: ScreenSize, hudDisplayId: number | null, start: SetupStart): { setup: Setup; dropped: number } {
  const { cols, rows } = gridFor(screen.width, screen.height);
  const layouts: Layout[] = start === 'ready' ? starterLayouts(cols, rows)
    : start === 'copy' ? structuredClone(s.layouts)
    : [{ id: newUid(), grid: GRID_VERSION, name: 'Page 1', cols, rows, theme: 'deepspace', items: [] }];
  const dropped = start === 'copy' ? fitPages(layouts, screen) : 0;
  return { setup: { id: newUid(), name: name.trim().slice(0, 40) || screen.name, screen, layouts, activeLayout: start === 'copy' ? s.activeLayout : layouts[0].id, hudDisplayId }, dropped };
}

/** Fit pages to a screen. Returns how many blocks found no room and were removed. */
export function fitPages(layouts: Layout[], screen: ScreenSize): number {
  const { cols, rows } = gridFor(screen.width, screen.height);
  return layouts.reduce((n, l) => n + (l.cols === cols && l.rows === rows ? 0 : reflow(l, cols, rows).length), 0);
}

// ---------- setup files ----------

export const SETUP_FILE_VERSION = 1;

/** What an exported setup holds. No passphrase, folders or ship pictures: those belong to one PC. */
export interface SetupFile {
  app: 'StellarSync';
  kind: 'setup';
  version: number;
  name: string;
  screen: ScreenSize;
  activeLayout: string;
  layouts: Layout[];
  /** light colours and alert limits apply to every setup, so whoever imports chooses whether to take them */
  lights?: LightSettings;
  alerts?: AlertSettings;
}

export const exportSetup = (s: Settings): SetupFile => ({
  app: 'StellarSync', kind: 'setup', version: SETUP_FILE_VERSION, name: s.setup.name, screen: s.setup.screen,
  activeLayout: s.activeLayout, layouts: s.layouts, lights: s.lights, alerts: s.alerts,
});

export type SetupRead = { file: SetupFile; /** blocks this version does not know or that do not fit */ skipped: number } | { error: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const word = (v: unknown): string | undefined => (typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : undefined);
const int = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const theme = (v: unknown): { theme?: ThemeName } => { const t = THEME_NAMES.find(([id]) => id === v); return t ? { theme: t[0] } : {}; };

function cleanPalette(v: unknown): Partial<Palette> {
  return isObj(v) ? Object.fromEntries(LIGHT_STATES.filter((l) => isHex(v[l.id])).map((l) => [l.id, v[l.id]])) : {};
}

function cleanOpts(v: unknown): BlockOptions | undefined {
  if (!isObj(v)) return undefined;
  const o: BlockOptions = {};
  // an action block with no action picked yet has ''
  if (word(v.action) || v.action === '') o.action = v.action as string;
  if (text(v.label, 60)) o.label = text(v.label, 60);
  if (word(v.icon)) o.icon = word(v.icon);
  if (word(v.look)) o.look = word(v.look);
  if (word(v.page)) o.page = word(v.page);
  if (int(v.holdMs, 0, 60000)) o.holdMs = v.holdMs as number;
  if (typeof v.words === 'string' && Object.hasOwn(WORDS, v.words)) o.words = v.words as BlockOptions['words'];
  const lights = cleanPalette(v.lights);
  if (Object.keys(lights).length) o.lights = lights;
  const tabs = Array.isArray(v.tabs) ? LOG_TABS.map((t) => t.id).filter((id) => (v.tabs as unknown[]).includes(id)) : [];
  if (tabs.length) o.tabs = tabs;
  return Object.keys(o).length ? o : undefined;
}

function cleanAlerts(v: unknown): AlertSettings | undefined {
  if (!isObj(v)) return undefined;
  const out: AlertSettings = {};
  for (const r of ALERT_RULES) {
    const c = v[r.id];
    if (!isObj(c) || typeof c.enabled !== 'boolean') continue;
    out[r.id] = { enabled: c.enabled, ...(Number.isFinite(c.a) ? { a: c.a as number } : {}), ...(Number.isFinite(c.b) ? { b: c.b as number } : {}) };
  }
  return out;
}

/** Reads a setup file, which may come from another player: only known fields with sensible values are kept. */
export function readSetup(raw: string): SetupRead {
  let f: unknown;
  try { f = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { f = null; }
  if (!isObj(f) || f.app !== 'StellarSync' || f.kind !== 'setup') return { error: 'That file is not a StellarSync setup.' };
  const newer = { error: 'That setup was made with a newer version of StellarSync. Update the app, then import it again.' };
  const damaged = { error: 'That setup file is damaged, so it was not imported.' };
  if (!int(f.version, 1, 1e6)) return damaged;
  if ((f.version as number) > SETUP_FILE_VERSION) return newer;
  const sc = f.screen;
  if (!isObj(sc) || !int(sc.width, MIN_SCREEN, MAX_SCREEN) || !int(sc.height, MIN_SCREEN, MAX_SCREEN)) return damaged;
  const screen: ScreenSize = { name: text(sc.name, 40) || 'Other screen', width: sc.width as number, height: sc.height as number };

  let skipped = 0;
  const layouts: Layout[] = [];
  for (const p of list(f.layouts).slice(0, 100)) {
    const id = word(p.id);
    if (!id || layouts.some((l) => l.id === id) || !int(p.cols, 1, 200) || !int(p.rows, 1, 200)) return damaged;
    if (int(p.grid, GRID_VERSION + 1, 1e6)) return newer;
    const l: Layout = {
      id, grid: int(p.grid, 1, GRID_VERSION) ? (p.grid as number) : 1, name: text(p.name, 30) || `Page ${layouts.length + 1}`, cols: p.cols as number, rows: p.rows as number,
      theme: p.theme === 'mixed' ? 'mixed' : theme(p.theme).theme ?? 'deepspace', items: [],
    };
    if ((p.auto === 'ship' || p.auto === 'foot') && !layouts.some((x) => x.auto === p.auto)) l.auto = p.auto;
    const rect = (r: Obj) => ({ x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number });
    const whole = (r: Obj) => int(r.x, 0, 400) && int(r.y, 0, 400) && int(r.w, 1, 400) && int(r.h, 1, 400);
    const frames: Frame[] = list(p.frames).filter(whole).map((r) => ({ id: newUid(), title: text(r.title, 24) || 'Section', ...rect(r), ...theme(r.theme) }));
    if (frames.length) l.frames = frames;
    const items = list(p.items).filter((r) => whole(r) && typeof r.block === 'string' && typeof r.view === 'string');
    l.items = items.map((r): Placed => { const opts = cleanOpts(r.opts); return { uid: newUid(), block: r.block as string, view: r.view as string, ...rect(r), ...(opts ? { opts } : {}), ...theme(r.theme) }; });
    upgradeLayout(l);
    const kept: Placed[] = [];
    for (const it of l.items) {
      const v = findView(it.block, it.view)?.view;
      const sized = v && { ...it, w: v.w, h: v.h };
      if (sized && fits(kept, sized, l.cols, l.rows)) kept.push(sized);
    }
    skipped += (Array.isArray(p.items) ? p.items.length : 0) - kept.length;
    l.items = kept;
    if (l.frames) l.frames = l.frames.filter((x, i, all) => frameFits(all.slice(0, i), x, l.cols, l.rows));
    layouts.push(l);
  }
  if (!layouts.length) return damaged;
  const file: SetupFile = {
    app: 'StellarSync', kind: 'setup', version: SETUP_FILE_VERSION, name: text(f.name, 40) || screen.name, screen, layouts,
    activeLayout: layouts.some((l) => l.id === f.activeLayout) ? (f.activeLayout as string) : layouts[0].id,
  };
  if (isObj(f.lights)) {
    const palette = cleanPalette(f.lights.palette), preset = f.lights.preset;
    if (Object.keys(palette).length === LIGHT_STATES.length) file.lights = { preset: LIGHT_PRESETS.some((x) => x.id === preset) ? (preset as string) : 'custom', palette: palette as Palette };
  }
  const alerts = cleanAlerts(f.alerts);
  if (alerts) file.alerts = alerts;
  return { file, skipped };
}

/** Add an imported setup beside the ones already here, and open it. */
export function importSetup(s: Settings, f: SetupFile, takeColours: boolean): Settings {
  const taken = new Set([s.setup, ...s.otherSetups].map((x) => x.name));
  let name = f.name;
  for (let n = 2; taken.has(name); n++) name = `${f.name} (${n})`;
  const next = addSetup(s, { id: newUid(), name, screen: f.screen, layouts: f.layouts, activeLayout: f.activeLayout, hudDisplayId: null });
  return takeColours ? { ...next, ...(f.lights ? { lights: f.lights } : {}), ...(f.alerts ? { alerts: f.alerts } : {}) } : next;
}

/** What the designer asks the app to do with setups. */
export type SetupCommand =
  | { type: 'switch'; id: string }
  | { type: 'create'; name: string; screen: ScreenSize; hudDisplayId: number | null; start: SetupStart }
  | { type: 'delete' }
  | { type: 'import'; file: SetupFile; takeColours: boolean };
