import { BLOCKS, FULL, SPACE_LOOKS, findView, type BlockOptions, type Category } from './blocks';
import type { PageContext } from './pages';

export type ThemeName = 'terminal' | 'tiles' | 'deepspace' | 'cockpit';
export type ThemeChoice = ThemeName | 'mixed';

export const THEME_NAMES: [ThemeName, string][] = [['terminal', 'Terminal'], ['tiles', 'Tiles'], ['deepspace', 'Deep Space'], ['cockpit', 'Cockpit']];

export interface Placed {
  uid: string;
  block: string;
  view: string;
  x: number;
  y: number;
  w: number;
  h: number;
  opts?: BlockOptions;
  /** per-block theme override */
  theme?: ThemeName;
}

/** A titled frame drawn around a group of blocks, like the POWER or GEAR sections of a cockpit panel. */
export interface Frame {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** the frame's own theme; unset = the page's */
  theme?: ThemeName;
}

/** Saved with each page. 1 (or missing) = pages from 0.3 and older, whose squares were twice as big. */
export const GRID_VERSION = 2;

export interface Layout {
  id: string;
  /** see GRID_VERSION */
  grid?: number;
  name: string;
  cols: number;
  rows: number;
  theme: ThemeChoice;
  items: Placed[];
  /** open this page by itself when the player boards a ship or gets out; at most one page for each */
  auto?: PageContext;
  /** section frames; blocks wholly inside one are drawn a little smaller to make room for its title */
  frames?: Frame[];
}

/**
 * Nominal cell size and gap, in CSS pixels, before the grid is scaled to fit the screen. Two cells and the gap
 * between them are 200 px, the size of a standard block (FULL cells each way).
 */
export const CELL = 94;
export const GAP = 12;
export const PAD = 12;
export { FULL };

/** The grid that fits a screen of this size with cells close to CELL px. */
export function gridFor(width: number, height: number): { cols: number; rows: number } {
  const fit = (px: number) => Math.max(1, Math.floor((px - 2 * PAD + GAP) / (CELL + GAP)));
  return { cols: fit(width), rows: fit(height) };
}

/** Pixel size of the unscaled grid. */
export function gridPx(cols: number, rows: number): { width: number; height: number } {
  return { width: cols * CELL + (cols - 1) * GAP + 2 * PAD, height: rows * CELL + (rows - 1) * GAP + 2 * PAD };
}

export const MIXED: Record<Category, ThemeName> = {
  flight: 'deepspace', ship: 'tiles', travel: 'deepspace', combat: 'deepspace', pilot: 'terminal', game: 'deepspace', alerts: 'tiles', actions: 'tiles',
};

/** A page's section frames in Mixed take the Cockpit look they were made for. */
export const frameTheme = (f: Frame, layout: Pick<Layout, 'theme'>): ThemeName => f.theme ?? (layout.theme === 'mixed' ? 'cockpit' : layout.theme);

export function themeFor(item: Placed, layout: Pick<Layout, 'theme'>): ThemeName {
  if (item.theme) return item.theme;
  if (layout.theme !== 'mixed') return layout.theme;
  const def = BLOCKS.find((b) => b.id === item.block);
  return def ? MIXED[def.category] : 'deepspace';
}

const overlaps = (a: Pick<Placed, 'x' | 'y' | 'w' | 'h'>, b: Pick<Placed, 'x' | 'y' | 'w' | 'h'>) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function fits(items: Placed[], cand: Pick<Placed, 'x' | 'y' | 'w' | 'h'>, cols: number, rows: number, ignoreUid?: string): boolean {
  if (cand.x < 0 || cand.y < 0 || cand.x + cand.w > cols || cand.y + cand.h > rows) return false;
  return !items.some((it) => it.uid !== ignoreUid && overlaps(it, cand));
}

/**
 * First free spot. On short, wide grids (the Edge is 24×6) it fills column by column so related blocks stay
 * side by side; on taller grids it fills row by row.
 */
export function findSpot(items: Placed[], w: number, h: number, cols: number, rows: number): { x: number; y: number } | null {
  const free = (x: number, y: number) => fits(items, { x, y, w, h }, cols, rows);
  // standard blocks line up with each other first; a spot between the lines is the second choice
  for (const [sx, sy] of [[w > 1 ? FULL : 1, h > 1 ? FULL : 1], [1, 1]] as const) {
    if (rows <= 3 * FULL + 1) {
      for (let x = 0; x + w <= cols; x += sx) for (let y = 0; y + h <= rows; y += sy) if (free(x, y)) return { x, y };
    } else {
      for (let y = 0; y + h <= rows; y += sy) for (let x = 0; x + w <= cols; x += sx) if (free(x, y)) return { x, y };
    }
  }
  return null;
}

let counter = 0;
export const newUid = () => `b${Date.now().toString(36)}${(counter++).toString(36)}`;

export function place(layout: Layout, block: string, view: string, at?: { x: number; y: number }, opts?: BlockOptions): Placed | null {
  const found = findView(block, view);
  if (!found) return null;
  const { w, h } = found.view;
  const spot = at && fits(layout.items, { ...at, w, h }, layout.cols, layout.rows) ? at : findSpot(layout.items, w, h, layout.cols, layout.rows);
  if (!spot) return null;
  const item: Placed = { uid: newUid(), block, view, ...spot, w, h, ...(opts ? { opts } : {}) };
  layout.items.push(item);
  return item;
}

/** Room a frame takes for its title strip and edges, in unscaled pixels. */
export const FRAME_TITLE = 34;
export const FRAME_EDGE = 8;

type Rect = Pick<Placed, 'x' | 'y' | 'w' | 'h'>;
const px = (n: number) => PAD + n * (CELL + GAP);
const span = (n: number) => n * CELL + (n - 1) * GAP;

export const inside = (it: Rect, f: Rect) => it.x >= f.x && it.y >= f.y && it.x + it.w <= f.x + f.w && it.y + it.h <= f.y + f.h;

/** The frame a block sits wholly inside, if any. */
export const frameOf = (layout: Pick<Layout, 'frames'>, it: Rect): Frame | undefined => layout.frames?.find((f) => inside(it, f));

/** Where a block inside a frame is drawn: the frame's cells shrink evenly so the title strip fits above them. */
export function placeInFrame(f: Rect, it: Rect): { left: number; top: number; scale: number } {
  const fw = span(f.w), fh = span(f.h);
  const scale = Math.min((fw - 2 * FRAME_EDGE) / fw, (fh - FRAME_TITLE - FRAME_EDGE) / fh);
  const ox = px(f.x) + (fw - fw * scale) / 2, oy = px(f.y) + FRAME_TITLE;
  return { left: ox + (px(it.x) - px(f.x)) * scale, top: oy + (px(it.y) - px(f.y)) * scale, scale };
}

/** The frame's own box, reaching into the gaps around its cells. */
export const frameBox = (f: Rect) => ({ left: px(f.x) - GAP / 2 + 1, top: px(f.y) - GAP / 2 + 1, width: span(f.w) + GAP - 2, height: span(f.h) + GAP - 2 });

/** Frames may not overlap each other or leave the grid. */
export function frameFits(frames: Frame[], cand: Rect, cols: number, rows: number, ignoreId?: string): boolean {
  if (cand.w < 1 || cand.h < 1 || cand.x < 0 || cand.y < 0 || cand.x + cand.w > cols || cand.y + cand.h > rows) return false;
  return !frames.some((f) => f.id !== ignoreId && overlaps(f, cand));
}

const FIXED_BLOCKS = new Set(['fa_panel', 'pages', 'page_button', 'split_key', 'power_bank', 'flight_instruments', 'alert_list']);

/** The theme that draws a block just as 0.3 did, for blocks that had one fixed design then; undefined for the rest. */
function oldDesign(it: Placed): ThemeName | undefined {
  if (FIXED_BLOCKS.has(it.block)) return 'cockpit';
  if (it.block === 'master') return it.opts?.look === 'space' ? 'deepspace' : 'cockpit';
  if (it.block === 'mode_select') return it.view === 'split' ? 'deepspace' : 'cockpit';
  if (it.block !== 'action') return undefined;
  const look = it.opts?.look;
  if (it.view === 'lever' || it.view === 'wide') return 'cockpit';
  if (it.view === 'slide') return look === 'eject' ? 'cockpit' : 'deepspace';
  return !look || look === 'standard' ? undefined : SPACE_LOOKS.has(look) ? 'deepspace' : 'cockpit';
}

/**
 * Bring a page saved by 0.3 or older to the finer grid. Every size and place doubles, so nothing moves on screen,
 * and blocks that ignored the theme get the theme that matches how they looked. Returns true when it changed the page.
 */
export function upgradeLayout(l: Layout): boolean {
  if ((l.grid ?? 1) >= GRID_VERSION) return false;
  l.cols *= 2;
  l.rows *= 2;
  for (const r of [...l.items, ...(l.frames ?? [])]) { r.x *= 2; r.y *= 2; r.w *= 2; r.h *= 2; }
  for (const it of l.items) { const t = oldDesign(it); if (t) it.theme = t; }
  for (const f of l.frames ?? []) f.theme = 'cockpit';
  l.grid = GRID_VERSION;
  return true;
}

/** Drop items that no longer fit (e.g. after a smaller screen was picked) and unknown blocks. Returns how many were removed. */
export function normalise(layout: Layout): number {
  const kept: Placed[] = [];
  for (const it of layout.items) {
    if (!findView(it.block, it.view)) continue;
    if (fits(kept, it, layout.cols, layout.rows)) kept.push(it);
  }
  const removed = layout.items.length - kept.length;
  layout.items = kept;
  if (layout.frames) layout.frames = layout.frames.filter((f, i, all) => frameFits(all.slice(0, i), f, layout.cols, layout.rows));
  return removed;
}

type Wanted = [block: string, view: string, opts?: BlockOptions];

/** Ready-made pages. Blocks go on in this order until the grid is full. */
const STARTERS = {
  main: {
    name: 'Main', auto: undefined, blocks: [
      ['pages', 'tabs'], ['master', 'pair'], ['alert_list', 'list'], ['contract', 'objective'], ['location', 'crumb'], ['wallet', 'digits'],
      ['hull', 'digits'], ['shields', 'ring'], ['hydrogen', 'ring'], ['quantum_fuel', 'ring'], ['speed', 'digits'], ['crimestat', 'digits'],
      ['vitals', 'list'], ['qt', 'summary'], ['events', 'feed'], ['universe_time', 'digits'], ['fps', 'digits'], ['ping', 'digits'],
    ],
  },
  flight: {
    name: 'Flight', auto: 'ship', blocks: [
      ['shields', 'holo'], ['speed', 'digits'], ['heading', 'compass'], ['hull', 'digits'], ['boost', 'ring'],
      ['hydrogen', 'ring'], ['quantum_fuel', 'ring'], ['annunciators', 'panel'], ['master_mode', 'selector'],
      ['qt', 'summary'], ['g_meter', 'digits'], ['vsi', 'zero'], ['radar_altitude', 'digits'], ['pages', 'steps'], ['vitals', 'list'],
      ['action', 'button', { action: 'v_toggle_landing_system' }], ['action', 'button', { action: 'v_lights' }],
      ['action', 'button', { action: 'v_toggle_all_doors' }], ['link', 'chips'],
    ],
  },
  foot: {
    name: 'On foot', auto: 'foot', blocks: [
      ['vitals', 'list'], ['heart_rate', 'trace'], ['body_temp', 'digits'], ['environment', 'list'], ['contract', 'objective'],
      ['location', 'crumb'], ['pages', 'steps'], ['radiation', 'digits'], ['armistice', 'state'], ['crimestat', 'digits'],
      ['master', 'pair'], ['alert_list', 'list'], ['contract', 'time'], ['jurisdiction', 'text'], ['wallet', 'digits'],
      ['action', 'button', { action: 'toggleEquipHelmet' }], ['action', 'button', { action: 'v_starmap' }], ['events', 'feed'],
      ['universe_time', 'digits'], ['link', 'chips'],
    ],
  },
} satisfies Record<string, { name: string; auto?: PageContext; blocks: Wanted[] }>;

export type StarterId = keyof typeof STARTERS;

/** A ready-made page for this grid. Made for the Xeneon Edge's 24×6, but works on any grid. */
export function starterLayout(id: StarterId, cols: number, rows: number): Layout {
  const s: { name: string; auto?: PageContext; blocks: Wanted[] } = STARTERS[id];
  const l: Layout = { id, grid: GRID_VERSION, name: s.name, cols, rows, theme: 'deepspace', items: [], ...(s.auto ? { auto: s.auto } : {}) };
  for (const [b, v, o] of s.blocks) place(l, b, v, undefined, o);
  return l;
}

/** The pages a new player starts with. */
export const starterLayouts = (cols: number, rows: number): Layout[] => (['main', 'flight', 'foot'] as const).map((id) => starterLayout(id, cols, rows));

/**
 * Fit a layout to a new grid size (another display was picked). Blocks keep their place when they still fit,
 * otherwise they move to the first free spot. Returns the blocks that found no room.
 */
export function reflow(layout: Layout, cols: number, rows: number): Placed[] {
  const keep: Placed[] = [];
  const move: Placed[] = [];
  for (const it of layout.items) (fits(keep, it, cols, rows) ? keep : move).push(it);
  const dropped: Placed[] = [];
  for (const it of move) {
    const spot = findSpot(keep, it.w, it.h, cols, rows);
    if (spot) keep.push({ ...it, ...spot });
    else dropped.push(it);
  }
  layout.cols = cols;
  layout.rows = rows;
  layout.items = keep;
  if (layout.frames) layout.frames = layout.frames.filter((f) => frameFits([], f, cols, rows));
  return dropped;
}
