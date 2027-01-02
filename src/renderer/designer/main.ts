import { ALERT_RULES, ruleConfig, type AlertRuleConfig } from '../../shared/alerts';
import { ACTION_PRESETS, BLOCKS, BUTTON_LOOKS, CATEGORY_LABEL, PAGE_ICONS, SLIDE_LOOKS, SPLIT_PAIRS, WIDE_LOOKS, WORDS, findView, type BlockDef, type BlockOptions, type Category, type WordsId } from '../../shared/blocks';
import { LOG_TABS, shownTabs } from '../../shared/gamelog';
import { LIGHT_PRESETS, LIGHT_STATES, effectivePalette, isHex, type LightState, type Palette } from '../../shared/lights';
import type { DisplayInfo, ShipArt } from '../../shared/bridge';
import type { PageContext } from '../../shared/pages';
import { CELL, GAP, GRID_VERSION, PAD, THEME_NAMES, fits, frameFits, frameOf, frameTheme, gridFor, placeInFrame, type Frame, gridPx, newUid, place, starterLayout, type Layout, type StarterId, type Placed, type ThemeChoice, type ThemeName } from '../../shared/layout';
import type { Settings } from '../../shared/settings';
import { KNOWN_SCREENS, MAX_SCREEN, MIN_SCREEN, displayFor, fitPages, sameSize, type ScreenSize, type SetupCommand, type SetupStart } from '../../shared/setups';
import { Live, cellLeft } from '../live';
import { frameHtml } from '../looks';

type Attrs = Record<string, string | number | boolean | EventListener | undefined>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of kids) if (c) el.append(c);
  return el;
}
const icon = (name: string, size = 18, color?: string) => h('span', { class: `ic i-${name}`, style: `width:${size}px;height:${size}px${color ? `;color:${color}` : ''}` });

const live = await new Live().init();
live.editing = live.control.page;
let displays: DisplayInfo[] = await window.hud.listDisplays();
let selected: string | null = null;
/** the section frame being edited, and whether the next drag on the display draws a new one */
let selectedFrame: string | null = null;
let drawingFrame = false;
let rsiShips: { name: string; url: string; ctm: string | null }[] | null = null;
let currentArt: ShipArt | null = null;

const $ = (id: string) => document.getElementById(id)!;
const canvas = $('canvas');
const frameEl = $('frame');

// ---------- settings ----------

let saveTimer: number | undefined;
function commit(mutate: (s: Settings) => void): void {
  const s = structuredClone(live.settings);
  mutate(s);
  if (JSON.stringify([s.shipImages, s.shipLinks, s.rsiHolograms]) !== JSON.stringify([live.settings.shipImages, live.settings.shipLinks, live.settings.rsiHolograms])) {
    live.resetArt();
    currentArt = null;
  }
  live.settings = s;
  live.holdRemote = true;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flush, 150);
  renderAll();
}
async function flush(): Promise<void> {
  clearTimeout(saveTimer);
  const saved = live.settings;
  await window.hud.saveSettings(saved);
  if (live.settings === saved) live.holdRemote = false;
}

/** Edit this page, and put it on the HUD so changes show up there. */
async function openPage(id: string): Promise<void> {
  selected = null;
  live.editing = id;
  renderAll();
  if (live.holdRemote) await flush(); // the HUD can only open a page it has been told about
  await window.hud.control({ type: 'page', id });
}

const layout = (): Layout => live.layout;
function mutateLayout(fn: (l: Layout) => void): void {
  commit((s) => {
    const id = live.layout.id;
    fn(s.layouts.find((x) => x.id === id)!);
  });
}

/** The connected display the HUD goes on; undefined while this setup's screen is not connected. */
const hudDisplayInfo = (): DisplayInfo | undefined => displayFor(displays, live.settings.hudDisplayId, live.settings.setup.screen);

const sizeText = (s: { width: number; height: number }) => `${s.width} × ${s.height}`;
const setupGrid = () => gridFor(live.settings.setup.screen.width, live.settings.setup.screen.height);

/** Setups live in the main process: send it our edits, let it do the change, then show the setup it opened. */
async function runSetup(c: SetupCommand): Promise<void> {
  if (live.holdRemote) await flush();
  const note = await window.hud.setup(c);
  clearTimeout(saveTimer);
  live.holdRemote = false;
  live.settings = await window.hud.getSettings();
  live.control = await window.hud.getControl();
  live.editing = live.control.page;
  selected = null; selectedFrame = null; drawingFrame = false;
  live.resetArt();
  renderAll();
  if (note) toast(note);
}

// ---------- top bar ----------

function renderLink(): void {
  const l = live.link;
  const el = $('link');
  const color = l.status === 'connected' ? 'var(--ok)' : l.status === 'connecting' ? 'var(--warn)' : 'var(--bad)';
  const text = l.status === 'connected' ? `● TELEMETRY LIVE · ${Math.round(l.rate ?? 0)} Hz` : `● ${l.status.toUpperCase()}`;
  el.replaceChildren(
    h('span', { style: `color:${color}`, text: window.hud.fake ? `${text} · FAKE GAME` : text }),
    h('br'),
    h('span', { style: 'color:var(--muted);font-weight:500', text: l.status === 'connected' ? `${live.settings.host}:${live.settings.port}` : l.message ?? `${live.settings.host}:${live.settings.port}` }),
  );
}

function renderBar(): void {
  const s = live.settings;
  const sel = $('display') as HTMLSelectElement;
  const cur = hudDisplayInfo();
  const { screen } = s.setup;
  sel.replaceChildren(
    ...(cur && displays.some((d) => sameSize(d, screen)) ? [] : [h('option', { value: '', selected: !cur, text: `Not connected · ${screen.name} · ${sizeText(screen)}` })]),
    ...displays.map((d, i) => h('option', {
      value: d.id, selected: d.id === cur?.id,
      text: `Display ${i + 1}${d.primary ? ' · main' : ''} · ${sizeText(d)}${d.label ? ` · ${d.label}` : ''}`,
    })));
  const all = [s.setup, ...s.otherSetups].sort((a, b) => a.name.localeCompare(b.name));
  ($('setup') as HTMLSelectElement).replaceChildren(
    ...all.map((x) => h('option', { value: x.id, selected: x.id === s.setup.id, text: `${x.name} · ${sizeText(x.screen)}` })),
    h('option', { value: '+new', text: '+ New setup…' }),
    h('option', { value: '+import', text: 'Import a setup…' }));
  ($('windowed') as HTMLInputElement).checked = s.hudWindowed;
  $('toggleHud').textContent = live.control.hudVisible ? (cur || s.hudWindowed ? 'Hide HUD' : 'Hide preview') : cur || s.hudWindowed ? 'Show HUD' : 'Preview HUD';
  $('toggleHud').title = cur ? '' : 'This setup\u2019s screen is not connected, so the HUD opens in a window';

  const themes: [ThemeChoice, string][] = [...THEME_NAMES, ['mixed', 'Mixed']];
  $('themes').replaceChildren(...themes.map(([id, label]) => h('button', {
    class: `btn${layout().theme === id ? ' on' : ''}`, text: label, title: id === 'mixed' ? 'Ship and action blocks use Tiles, pilot blocks use Terminal, the rest Deep Space' : undefined,
    onclick: () => mutateLayout((l) => { l.theme = id; }),
  })));

  $('pages').replaceChildren(
    ...s.layouts.map((l) => h('button', {
      class: `btn${l.id === layout().id ? ' on' : ''}`, 'data-page': l.id,
      title: [l.id === live.control.page ? 'On the HUD now' : '', l.auto ? `Opens by itself ${AUTO_LABEL[l.auto]}` : ''].filter(Boolean).join('. ') || undefined,
      onclick: () => void openPage(l.id),
      ondblclick: () => renamePage(l.id),
    }, l.id === live.control.page ? h('span', { class: 'onhud', 'aria-label': 'On the HUD now' }) : null, l.name)),
    addPagePicker(),
  );
  ($('autoPages') as HTMLInputElement).checked = live.control.autoPages;
}

const AUTO_LABEL: Record<PageContext, string> = { ship: 'when you board a ship', foot: 'when you are on foot' };

function addPagePicker(): HTMLElement {
  const sel = h('select', { 'aria-label': 'Add a page', title: 'Add a page', class: 'addpage' }) as HTMLSelectElement;
  sel.append(...([['', '+ Add page'], ['blank', 'Blank page'], ['copy', 'Copy of this page'], ['main', 'Main (ready-made)'], ['flight', 'Flight (ready-made)'], ['foot', 'On foot (ready-made)']] as const)
    .map(([value, text]) => h('option', { value, text })));
  sel.addEventListener('change', () => { if (sel.value) addPage(sel.value as 'blank' | 'copy' | StarterId); });
  return sel;
}

function addPage(kind: 'blank' | 'copy' | StarterId): void {
  const g = setupGrid();
  const id = newUid();
  const cur = layout();
  const page: Layout = kind === 'blank' ? { id, grid: GRID_VERSION, name: `Page ${live.settings.layouts.length + 1}`, cols: g.cols, rows: g.rows, theme: cur.theme, items: [] }
    : kind === 'copy' ? { ...structuredClone(cur), id, name: `${cur.name} copy`.slice(0, 30), auto: undefined, items: cur.items.map((i) => ({ ...structuredClone(i), uid: newUid() })) }
    : { ...starterLayout(kind, g.cols, g.rows), id, theme: cur.theme };
  // only one page can open by itself for each place, and one the player already set up wins
  if (page.auto && live.settings.layouts.some((l) => l.auto === page.auto)) delete page.auto;
  commit((s) => { s.layouts.push(page); });
  void openPage(id);
}

function renamePage(id: string): void {
  const l = live.settings.layouts.find((x) => x.id === id);
  if (!l) return;
  const btn = $('pages').querySelector<HTMLElement>(`[data-page="${id}"]`);
  const input = h('input', { type: 'text', value: l.name, 'aria-label': 'Page name', style: 'width:140px' }) as HTMLInputElement;
  const done = () => commit((s) => { const x = s.layouts.find((y) => y.id === id); if (x && input.value.trim()) x.name = input.value.trim().slice(0, 30); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = l.name; input.blur(); } });
  input.addEventListener('blur', done);
  btn?.replaceWith(input);
  input.focus();
  input.select();
}

$('display').addEventListener('change', (e) => {
  const { value } = e.target as HTMLSelectElement;
  const d = displays.find((x) => x.id === Number(value));
  commit((s) => { s.hudDisplayId = value && d ? d.id : null; });
  const { screen } = live.settings.setup;
  if (value && d && !sameSize(d, screen)) toast(`These pages are made for ${sizeText(screen)}, so they are scaled to fit. To refit them to this display, use Change screen under Setup.`);
});
$('setup').addEventListener('change', (e) => {
  const { value } = e.target as HTMLSelectElement;
  renderBar(); // back to the open setup until something is done
  if (value === '+new') newSetupDialog();
  else if (value === '+import') void importDialog();
  else void runSetup({ type: 'switch', id: value });
});
$('windowed').addEventListener('change', (e) => commit((s) => { s.hudWindowed = (e.target as HTMLInputElement).checked; }));
$('toggleHud').addEventListener('click', () => void window.hud.control({ type: 'hud', show: !live.control.hudVisible }));
$('autoPages').addEventListener('change', (e) => void window.hud.control({ type: 'auto', on: (e.target as HTMLInputElement).checked }));

function toast(text: string): void {
  const t = h('div', { class: 'toast', role: 'status', text });
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
}

// ---------- setups ----------

/** A small form over the designer. ok returns a message to keep it open. */
function openDialog(title: string, okText: string, body: (Node | null)[], ok: () => string | void): void {
  const problem = h('div', { class: 'note warn', role: 'alert', hidden: true });
  const form = h('form', { method: 'dialog' }, h('h2', { text: title }), ...body, problem,
    h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => d.close() }), h('button', { type: 'submit', class: 'btn primary', text: okText })));
  const d = h('dialog', { class: 'dlg', 'aria-label': title }, form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const p = ok();
    if (p) { problem.textContent = p; problem.hidden = false; } else d.close();
  });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

/** Pick a screen, connected or not. value() returns a message when the custom size makes no sense. */
function screenPicker(start?: ScreenSize): { nodes: Node[]; value: () => { screen: ScreenSize; displayId: number | null } | string } {
  const known = [...KNOWN_SCREENS];
  if (start && !known.some((k) => sameSize(k, start))) known.unshift(start);
  const offline = known.filter((k) => !displays.some((d) => !d.primary && sameSize(d, k)));
  const sel = h('select', { 'aria-label': 'Screen' },
    h('optgroup', { label: 'Not connected' }, ...offline.map((k) => h('option', { value: `k${known.indexOf(k)}`, text: `${k.name} · ${sizeText(k)}` }))),
    h('optgroup', { label: 'Connected now' }, ...displays.map((d, i) => h('option', { value: `d${d.id}`, text: `Display ${i + 1}${d.primary ? ' · main' : ''} · ${sizeText(d)}${d.label ? ` · ${d.label}` : ''}` }))),
    h('option', { value: 'custom', text: 'Another size…' }));
  const num = (label: string, value: number) => h('input', { type: 'number', min: MIN_SCREEN, max: MAX_SCREEN, value, 'aria-label': label });
  const w = num('Width in pixels', start?.width ?? 1920), hh = num('Height in pixels', start?.height ?? 480);
  const size = h('div', { class: 'row', hidden: true }, h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Width' }), w), h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Height' }), hh));
  sel.addEventListener('change', () => { size.hidden = sel.value !== 'custom'; });
  return {
    nodes: [h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Screen' }), sel), size],
    value: () => {
      if (sel.value.startsWith('k')) return { screen: { ...known[Number(sel.value.slice(1))] }, displayId: null };
      const d = displays.find((x) => `d${x.id}` === sel.value);
      if (d) return { screen: { name: d.label, width: d.width, height: d.height }, displayId: d.id };
      const width = Number(w.value), height = Number(hh.value);
      if (![width, height].every((n) => Number.isInteger(n) && n >= MIN_SCREEN && n <= MAX_SCREEN)) return `Use whole pixels from ${MIN_SCREEN} to ${MAX_SCREEN} for the width and height.`;
      return { screen: { name: 'Other screen', width, height }, displayId: null };
    },
  };
}

function newSetupDialog(): void {
  const picker = screenPicker();
  const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Named after the screen if left empty', 'aria-label': 'Setup name' });
  const start = h('select', { 'aria-label': 'Start with' },
    h('option', { value: 'ready', text: 'Ready-made pages: Main, Flight and On foot' }), h('option', { value: 'copy', text: `Copy of ${live.settings.setup.name}` }), h('option', { value: 'blank', text: 'One blank page' }));
  openDialog('New setup', 'Create setup', [
    ...picker.nodes,
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Name' }), name),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Start with' }), start),
    h('div', { class: 'note', text: 'The screen does not have to be connected. Once it is, the HUD opens on it. Your other setups stay as they are.' }),
  ], () => {
    const v = picker.value();
    if (typeof v === 'string') return v;
    void runSetup({ type: 'create', name: name.value, screen: v.screen, hudDisplayId: v.displayId, start: start.value as SetupStart });
  });
}

function changeScreenDialog(): void {
  const picker = screenPicker(live.settings.setup.screen);
  openDialog('Change screen', 'Refit pages', [
    ...picker.nodes,
    h('div', { class: 'note warn', text: 'Every page in this setup is fitted to the new size. Blocks that find no room are removed. To keep this version too, make a new setup from a copy instead.' }),
  ], () => {
    const v = picker.value();
    if (typeof v === 'string') return v;
    let dropped = 0;
    commit((s) => { s.setup.screen = v.screen; s.hudDisplayId = v.displayId; dropped = fitPages(s.layouts, v.screen); });
    if (dropped) toast(`${dropped} block${dropped > 1 ? 's' : ''} did not fit on this screen and ${dropped > 1 ? 'were' : 'was'} removed.`);
  });
}

async function exportOpenSetup(): Promise<void> {
  if (live.holdRemote) await flush();
  const r = await window.hud.exportSetup();
  if (r) toast('saved' in r ? `Setup saved to ${r.saved}` : r.error);
}

async function importDialog(): Promise<void> {
  const r = await window.hud.readSetup();
  if (!r) return;
  if ('error' in r) return toast(r.error);
  const { file, skipped } = r;
  const differs = (file.lights && JSON.stringify(file.lights.palette) !== JSON.stringify(live.settings.lights.palette)) || (file.alerts && JSON.stringify(file.alerts) !== JSON.stringify(live.settings.alerts));
  const take = h('input', { type: 'checkbox' });
  openDialog('Import setup', 'Import', [
    h('div', { class: 'note' }, h('b', { text: file.name }), h('br'), `${file.screen.name} · ${sizeText(file.screen)}`, h('br'), `Pages: ${file.layouts.map((l) => l.name).join(', ')}`),
    skipped ? h('div', { class: 'note warn', text: `${skipped} block${skipped > 1 ? 's' : ''} in this file cannot be used in this version and will be left out.` }) : null,
    h('div', { class: 'note', text: 'It is added beside your own setups, which stay as they are.' }),
    differs ? h('label', { class: 'check wrap' }, take, 'Also use its light colours and alert limits, for all my setups') : null,
  ], () => { void runSetup({ type: 'import', file, takeColours: take.checked }); });
}

function deleteSetupDialog(): void {
  const { name } = live.settings.setup, n = live.settings.layouts.length;
  openDialog('Delete setup', 'Delete setup', [h('div', { class: 'note warn', text: `${name} and its ${n} page${n > 1 ? 's' : ''} will be deleted. This cannot be undone. Export it first if you may want it back.` })],
    () => { void runSetup({ type: 'delete' }); });
}

function setupSettings(): Node[] {
  const { setup, otherSetups, hudWindowed } = live.settings;
  const name = h('input', { type: 'text', value: setup.name, maxlength: 40, 'aria-label': 'Setup name' });
  name.addEventListener('change', () => commit((s) => { s.setup.name = name.value.trim() || s.setup.name; }));
  const btn = (text: string, onclick: () => void, cls = '') => h('button', { class: `btn small ${cls}`, text, onclick });
  return [
    h('span', { class: 'eyebrow accent', text: 'Setup' }),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Name' }), name),
    hudDisplayInfo() || hudWindowed ? null : h('div', { class: 'note', text: `${setup.screen.name} (${sizeText(setup.screen)}) is not connected. You can still build its pages here. The HUD opens on it when it is connected, or use Preview HUD to see it in a window.` }),
    h('div', { class: 'row', style: 'flex-wrap:wrap' },
      btn('Export…', () => void exportOpenSetup()), btn('Import…', () => void importDialog()), btn('New setup…', newSetupDialog), btn('Change screen…', changeScreenDialog),
      otherSetups.length ? btn('Delete setup', deleteSetupDialog, 'danger') : null),
  ].filter(Boolean) as Node[];
}

// ---------- library ----------

const CATEGORY_COLOR: Record<Category, string> = { flight: 'var(--cyan)', ship: 'var(--warn)', travel: 'var(--cyan)', combat: 'var(--bad)', pilot: 'var(--ok)', game: 'var(--muted)', alerts: 'var(--warn)', actions: 'var(--ok)' };

function dragData(e: DragEvent, block: string, view: string, opts?: object): void {
  e.dataTransfer!.setData('application/x-hud-block', JSON.stringify({ block, view, opts }));
  e.dataTransfer!.effectAllowed = 'copy';
  const v = findView(block, view)!.view;
  dragSize = { w: v.w, h: v.h };
}
let dragSize: { w: number; h: number } | null = null;

function renderLibrary(): void {
  const q = ($('search') as HTMLInputElement).value.trim().toLowerCase();
  const cats = Object.keys(CATEGORY_LABEL) as Category[];
  const out: Node[] = [];
  for (const cat of cats) {
    let defs = BLOCKS.filter((b) => b.category === cat && !b.action);
    if (q) defs = defs.filter((b) => `${b.name} ${b.field}`.toLowerCase().includes(q));
    const items: Node[] = defs.map((d) => libItem(d, cat));
    if (cat === 'actions') {
      const presets = ACTION_PRESETS.filter((p) => !q || `${p.label} ${p.action}`.toLowerCase().includes(q));
      items.push(...presets.map((p) => {
        const el = h('div', { class: 'lib-item', draggable: 'true', title: p.action },
          h('div', { class: 'name' }, icon(p.icon, 18, CATEGORY_COLOR[cat]), p.label));
        const opts = p.look ? { action: p.action, look: p.look } : { action: p.action };
        el.addEventListener('dragstart', (e) => dragData(e, 'action', 'button', opts));
        el.addEventListener('dblclick', () => addBlock('action', 'button', opts));
        return el;
      }));
      if (!q || 'other action'.includes(q)) {
        const el = h('div', { class: 'lib-item', draggable: 'true', title: 'Any action the game offers' },
          h('div', { class: 'name' }, icon('flightready', 18, CATEGORY_COLOR[cat]), 'Other action…'));
        el.addEventListener('dragstart', (e) => dragData(e, 'action', 'button', { action: '' }));
        el.addEventListener('dblclick', () => addBlock('action', 'button', { action: '' }));
        items.push(el);
      }
    }
    if (!items.length) continue;
    out.push(h('div', { class: 'cat' }, h('h3', { text: `${CATEGORY_LABEL[cat]} · ${items.length}` }), ...items));
  }
  $('library').replaceChildren(...out);
}

function libItem(d: BlockDef, cat: Category): HTMLElement {
  const first = d.views[0];
  const viewIcon = first.render({}, live.ctx(), {}).icon ?? 'ship';
  const el = h('div', { class: 'lib-item', draggable: 'true', title: d.field },
    h('div', { class: 'name' }, icon(viewIcon, 18, CATEGORY_COLOR[cat]), d.name),
    h('div', { class: 'views' }, ...d.views.map((v) => {
      const chip = h('span', { class: 'view', draggable: 'true', text: `${v.name} ${v.w}×${v.h}`, title: `Drag the ${v.name} view, or double-click to add it` });
      chip.addEventListener('dragstart', (e) => { e.stopPropagation(); dragData(e, d.id, v.id); });
      chip.addEventListener('dblclick', (e) => { e.stopPropagation(); addBlock(d.id, v.id); });
      return chip;
    })));
  el.addEventListener('dragstart', (e) => dragData(e, d.id, first.id));
  el.addEventListener('dblclick', () => addBlock(d.id, first.id));
  return el;
}

function addBlock(block: string, view: string, opts?: BlockOptions, at?: { x: number; y: number }): void {
  // a new page button opens the next page along, so it does something straight away
  if (block === 'page_button' && !opts?.page) {
    const ls = live.settings.layouts, i = ls.findIndex((l) => l.id === layout().id);
    const to = ls[(i + 1) % ls.length];
    if (to) opts = { ...opts, page: to.id };
  }
  let added: Placed | null = null;
  mutateLayout((l) => { added = place(l, block, view, at, opts); });
  if (!added) toast('No room for that block. Move or remove blocks, or pick a smaller view.');
  else { selected = (added as Placed).uid; renderAll(); }
}

$('search').addEventListener('input', renderLibrary);

// ---------- canvas ----------

let scale = 1;
const cellAt = (clientX: number, clientY: number, w: number, hh: number) => {
  const r = canvas.getBoundingClientRect();
  const px = (clientX - r.left) / scale - PAD, py = (clientY - r.top) / scale - PAD;
  return { x: Math.round(px / (CELL + GAP) - w / 2), y: Math.round(py / (CELL + GAP) - hh / 2) };
};

function ghost(at: { x: number; y: number; w: number; h: number } | null, ok = true): void {
  canvas.querySelector('.ghost')?.remove();
  if (!at) return;
  canvas.append(h('div', {
    class: `ghost${ok ? '' : ' bad'}`,
    style: `left:${cellLeft(at.x)}px;top:${cellLeft(at.y)}px;width:${at.w * CELL + (at.w - 1) * GAP}px;height:${at.h * CELL + (at.h - 1) * GAP}px`,
  }));
}

canvas.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('application/x-hud-block') || !dragSize) return;
  e.preventDefault();
  const at = { ...cellAt(e.clientX, e.clientY, dragSize.w, dragSize.h), ...dragSize };
  ghost(at, fits(layout().items, at, layout().cols, layout().rows));
});
canvas.addEventListener('dragleave', () => ghost(null));
canvas.addEventListener('drop', (e) => {
  e.preventDefault();
  ghost(null);
  const raw = e.dataTransfer?.getData('application/x-hud-block');
  if (!raw || !dragSize) return;
  const { block, view, opts } = JSON.parse(raw);
  addBlock(block, view, opts, cellAt(e.clientX, e.clientY, dragSize.w, dragSize.h));
  dragSize = null;
});

const slots = new Map<string, { el: HTMLElement; html: string }>();
let canvasKey = '';

function layoutCanvas(): void {
  const l = layout();
  const { width, height } = gridPx(l.cols, l.rows);
  const r = frameEl.getBoundingClientRect();
  scale = Math.min((r.width - 16) / width, (r.height - 16) / height, 1);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.style.transform = `translate(${Math.max(8, (r.width - width * scale) / 2)}px, 8px) scale(${scale})`;
  $('canvasTitle').textContent = `${l.name} · ${sizeText(live.settings.setup.screen)} · ${l.cols} × ${l.rows} grid · drawn at ${Math.round(scale * 100)}%`;
  $('canvasNote').textContent = `${l.items.length} blocks`;
}

function buildCanvas(): void {
  const l = layout();
  canvas.replaceChildren();
  slots.clear();
  for (let x = 0; x < l.cols; x++) for (let y = 0; y < l.rows; y++) {
    canvas.append(h('div', { class: 'gridcell', style: `left:${cellLeft(x)}px;top:${cellLeft(y)}px;width:${CELL}px;height:${CELL}px` }));
  }
  const accent = effectivePalette(live.settings.lights?.palette).warning;
  for (const f of l.frames ?? []) {
    canvas.insertAdjacentHTML('beforeend', frameHtml(f, accent, frameTheme(f, l)));
    const box = canvas.lastElementChild as HTMLElement;
    if (f.id === selectedFrame) box.classList.add('fsel');
    const tab = h('button', { type: 'button', class: 'frametab', 'aria-label': `${f.title} frame, select to edit`, style: `left:${box.style.left};top:${box.style.top};width:${box.style.width}` });
    tab.addEventListener('pointerdown', (e) => { e.stopPropagation(); selected = null; selectedFrame = f.id; drawingFrame = false; renderAll(); });
    canvas.append(tab);
  }
  for (const it of l.items) {
    const fr = frameOf(l, it);
    const at = fr ? placeInFrame(fr, it) : { left: cellLeft(it.x), top: cellLeft(it.y), scale: 1 };
    const el = h('div', { class: `slot${it.uid === selected ? ' sel' : ''}`, tabindex: 0, role: 'button', 'aria-label': `${findView(it.block, it.view)?.def.name ?? it.block}, select to edit`, style: `left:${at.left}px;top:${at.top}px${at.scale !== 1 ? `;transform-origin:0 0;transform:scale(${at.scale})` : ''}` });
    el.addEventListener('pointerdown', (e) => startMove(e, it));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { selected = it.uid; renderAll(); }
      if (e.key === 'Delete' || e.key === 'Backspace') removeSelected(it.uid);
    });
    canvas.append(el);
    slots.set(it.uid, { el, html: '' });
  }
  layoutCanvas();
}

function startMove(e: PointerEvent, it: Placed): void {
  if (e.button !== 0) return;
  const el = e.currentTarget as HTMLElement;
  const start = { x: e.clientX, y: e.clientY };
  let moved = false;
  let target = { x: it.x, y: it.y };
  el.setPointerCapture(e.pointerId);
  const move = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
    moved = true;
    el.classList.add('dragging');
    // move by whole squares from where it was, so the block does not jump to the pointer
    const step = (CELL + GAP) * scale;
    target = { x: it.x + Math.round((ev.clientX - start.x) / step), y: it.y + Math.round((ev.clientY - start.y) / step) };
    ghost({ ...target, w: it.w, h: it.h }, fits(layout().items, { ...target, w: it.w, h: it.h }, layout().cols, layout().rows, it.uid));
  };
  const up = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.classList.remove('dragging');
    ghost(null);
    if (!moved) { selected = it.uid; selectedFrame = null; renderAll(); return; }
    if (fits(layout().items, { ...target, w: it.w, h: it.h }, layout().cols, layout().rows, it.uid)) {
      mutateLayout((l) => { const x = l.items.find((i) => i.uid === it.uid); if (x) Object.assign(x, target); });
    }
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
}

function drawCanvas(): void {
  const l = layout();
  const key = JSON.stringify([l.id, l.cols, l.rows, selected, selectedFrame, l.frames, live.settings.lights?.palette.warning, l.theme, l.items.map((i) => [i.uid, i.x, i.y, i.w, i.h])]);
  if (key !== canvasKey) { canvasKey = key; buildCanvas(); }
  const ctx = live.ctx();
  for (const it of l.items) {
    const s = slots.get(it.uid);
    if (!s) continue;
    const html = live.html(it, l, ctx);
    if (html !== s.html) { s.el.innerHTML = html; s.html = html; }
  }
}

// ---------- right panel ----------

function removeSelected(uid: string): void {
  mutateLayout((l) => { l.items = l.items.filter((i) => i.uid !== uid); });
  selected = null;
  renderAll();
}

function renderPanel(): void {
  const panel = $('panel');
  const it = layout().items.find((i) => i.uid === selected);
  const fr = layout().frames?.find((f) => f.id === selectedFrame);
  panel.replaceChildren(...(it ? blockPanel(it) : fr ? framePanel(fr) : generalPanel()));
}

function setItem(uid: string, fn: (p: Placed) => void): void {
  mutateLayout((l) => { const x = l.items.find((i) => i.uid === uid); if (x) fn(x); });
}

function themePicker(title: string, cur: ThemeName | undefined, pick: (id: ThemeName | undefined) => void): Node {
  const themes: [ThemeName | undefined, string][] = [[undefined, 'Page theme'], ...THEME_NAMES];
  return h('div', { class: 'group' }, h('span', { class: 'eyebrow', text: title }), h('div', { class: 'seg' }, ...themes.map(([id, label]) => h('button', {
    class: `btn small${cur === id ? ' on' : ''}`, text: label, onclick: () => pick(id),
  }))));
}

/** What the button's two positions are called. */
function wordsPicker(it: Placed): Node {
  const sel = h('select', { 'aria-label': 'Wording' }) as HTMLSelectElement;
  sel.append(h('option', { value: '', text: 'Automatic (fits the action)', selected: !it.opts?.words }),
    ...Object.entries(WORDS).map(([id, w]) => h('option', { value: id, text: w.name, selected: id === it.opts?.words })));
  sel.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, words: (sel.value || undefined) as WordsId | undefined }; }));
  return h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Wording' }), sel);
}

function blockPanel(it: Placed): Node[] {
  const found = findView(it.block, it.view)!;
  const def = found.def;
  const model = live.model(it);
  const nodes: Node[] = [
    h('div', { class: 'row between' }, h('span', { class: 'eyebrow accent', text: 'Block settings' }), h('button', { class: 'btn small', text: 'Done', onclick: () => { selected = null; renderAll(); } })),
    h('h2', {}, icon(model?.icon ?? 'ship', 28, '#fff'), def.action ? (it.opts?.label || ACTION_PRESETS.find((p) => p.action === it.opts?.action)?.label || 'Touch action') : def.name),
    h('div', { class: 'src', text: def.field }),
  ];
  if (def.views.length > 1) {
    nodes.push(h('div', { class: 'group' }, h('span', { class: 'eyebrow', text: 'View' }), h('div', { class: 'seg' }, ...def.views.map((v) => h('button', {
      class: `btn small${v.id === it.view ? ' on' : ''}`, text: `${v.name} ${v.w}×${v.h}`,
      onclick: () => {
        const others = layout().items.filter((o) => o.uid !== it.uid);
        const cand = { x: it.x, y: it.y, w: v.w, h: v.h };
        if (!fits(others, cand, layout().cols, layout().rows)) return toast(`The ${v.name} view needs ${v.w}×${v.h} cells and does not fit here. Move the block first.`);
        setItem(it.uid, (p) => { p.view = v.id; p.w = v.w; p.h = v.h; });
      },
    })))));
  }
  nodes.push(themePicker('Block theme', it.theme, (id) => setItem(it.uid, (p) => { if (id) p.theme = id; else delete p.theme; })));

  const labelInput = h('input', { type: 'text', value: it.opts?.label ?? '', placeholder: model?.label ?? '', 'aria-label': 'Label' }) as HTMLInputElement;
  labelInput.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, label: labelInput.value.trim() || undefined }; }));
  nodes.push(h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Label' }), labelInput));

  if (def.action) nodes.push(...actionSettings(it));
  if (def.action || it.block === 'split_key') nodes.push(wordsPicker(it));
  if (it.block === 'page_button') nodes.push(...pageButtonSettings(it));
  if (def.action && it.view === 'button') nodes.push(lookPicker(it));
  if (def.action && it.view === 'wide') nodes.push(simpleLookPicker(it, WIDE_LOOKS, 'bigkey', 'Lift cover suits hold-to-confirm actions like self destruct: the cover lifts while you hold.'));
  if (def.action && it.view === 'slide') nodes.push(simpleLookPicker(it, SLIDE_LOOKS, 'slide', 'Drag the knob all the way across to send the action.'));
  if (it.block === 'split_key') nodes.push(splitPicker(it));
  if (it.block === 'master') nodes.push(h('div', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Cap style' }), h('div', { class: 'seg' },
    ...([['aircraft', 'Aircraft'], ['space', 'Space']] as const).map(([id, label]) => h('button', {
      class: `btn small${(it.opts?.look === 'space' ? 'space' : 'aircraft') === id ? ' on' : ''}`, text: label,
      onclick: () => setItem(it.uid, (p) => { p.opts = { ...p.opts, look: id === 'space' ? 'space' : undefined }; }),
    })))));
  if (model && ['button', 'master', 'panel', 'selector', 'alerts', 'chips', 'pagekey', 'bank'].includes(model.kind)) nodes.push(...blockLights(it));
  if (it.block === 'gamelog') nodes.push(tabPicker(it), ...logSettings());
  if (model?.kind === 'sync') nodes.push(h('div', { class: `note${live.sync ? '' : ' warn'}`, text: live.sync
    ? 'Linked to TalonScale Sync on this PC. Runs and ranks you tap wait there until you review and send them.'
    : 'Needs the TalonScale Sync app running on this PC, with Let StellarSync show my plans and session turned on in its settings. This app never sees your site key.' }));
  if (model?.kind === 'holo' || it.block === 'shields') nodes.push(...shipSettings());

  nodes.push(h('div', { class: 'row', style: 'margin-top:auto' },
    h('button', { class: 'btn', style: 'flex:1', text: 'Duplicate', onclick: () => addBlock(it.block, it.view, it.opts) }),
    h('button', { class: 'btn danger', style: 'flex:1', text: 'Remove', onclick: () => removeSelected(it.uid) })));
  return nodes;
}

/** Which page a page button opens, and its icon. Its name is the Label above; its size is the View. */
function pageButtonSettings(it: Placed): Node[] {
  const page = h('select', { 'aria-label': 'Page to open' }) as HTMLSelectElement;
  page.append(...live.settings.layouts.map((l) => h('option', { value: l.id, selected: l.id === it.opts?.page, text: l.name })));
  if (!live.settings.layouts.some((l) => l.id === it.opts?.page)) page.prepend(h('option', { value: '', selected: true, text: 'Pick a page' }));
  page.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, page: page.value || undefined }; }));
  const ic = h('select', { 'aria-label': 'Icon' }) as HTMLSelectElement;
  ic.append(h('option', { value: '', selected: !it.opts?.icon, text: 'Automatic (from the page)' }),
    ...PAGE_ICONS.map(([id, name]) => h('option', { value: id, selected: id === it.opts?.icon, text: name })));
  ic.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, icon: ic.value || undefined }; }));
  return [
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Opens page' }), page),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Icon' }), ic),
    h('p', { class: 'hint', text: 'Change the name with Label and the size with View. Leave Label empty to show the page name.' }),
  ];
}

function actionSettings(it: Placed): Node[] {
  const sel = h('select', { 'aria-label': 'Game action' }) as HTMLSelectElement;
  const acts = live.actions.length ? live.actions : ACTION_PRESETS.map((p) => ({ action_name: p.action, category: 'preset', holdable: false, label: p.label, hold_to_confirm: false }));
  const groups = new Map<string, HTMLOptGroupElement>();
  sel.append(h('option', { value: '', text: 'Pick an action…', selected: !it.opts?.action }));
  for (const a of acts) {
    let g = groups.get(a.category);
    if (!g) { g = h('optgroup', { label: a.category.replace(/_/g, ' ') }); groups.set(a.category, g); sel.append(g); }
    g.append(h('option', { value: a.action_name, selected: a.action_name === it.opts?.action, text: `${a.label ?? a.action_name}${a.hold_to_confirm ? ' (hold to confirm)' : ''}` }));
  }
  sel.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, action: sel.value }; }));
  const nodes: Node[] = [h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Game action' }), sel)];
  if (live.actions.find((a) => a.action_name === it.opts?.action)?.holdable) {
    const hold = h('input', { type: 'number', min: 0, max: 10000, step: 100, value: it.opts?.holdMs ?? 0, 'aria-label': 'Hold for milliseconds' }) as HTMLInputElement;
    hold.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, holdMs: Math.max(0, Math.min(10000, Number(hold.value) || 0)) || undefined }; }));
    nodes.push(h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Hold (ms, 0 = tap)' }), hold));
  }
  nodes.push(h('div', { class: `note${live.settings.actionsEnabled ? '' : ' warn'}`, text: live.settings.actionsEnabled
    ? 'Tap this block on the HUD to send the action. The game also needs Game Telemetry Actions turned on, and it limits how often actions can be sent. Combat actions are not offered by the game.'
    : 'Touch actions are off. Turn them on under Connection (click an empty part of the display) to send actions to the game.' }));
  return nodes;
}

/** Which tabs a log block shows. The first one is open until another is tapped. */
function tabPicker(it: Placed): Node {
  const shown = shownTabs(it.opts ?? {}).map((t) => t.id);
  return h('div', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Tabs' }), ...LOG_TABS.map((t) => {
    const box = h('input', { type: 'checkbox', checked: shown.includes(t.id) }) as HTMLInputElement;
    box.addEventListener('change', () => {
      const tabs = LOG_TABS.map((x) => x.id).filter((id) => (id === t.id ? box.checked : shown.includes(id)));
      if (!tabs.length) { box.checked = true; return toast('A log needs at least one tab.'); }
      setItem(it.uid, (p) => { p.opts = { ...p.opts, tabs: tabs.length === LOG_TABS.length ? undefined : tabs }; });
    });
    return h('label', { class: 'check slim' }, box, t.name);
  }));
}

function logSettings(): Node[] {
  const s = live.settings;
  const on = h('input', { type: 'checkbox', checked: s.watchLog }) as HTMLInputElement;
  on.addEventListener('change', () => commit((x) => { x.watchLog = on.checked; }));
  const folder = h('input', { type: 'text', value: s.gameFolder, 'aria-label': 'Game folder', spellcheck: 'false', title: s.gameFolder }) as HTMLInputElement;
  folder.addEventListener('change', () => commit((x) => { x.gameFolder = folder.value.trim(); }));
  const pick = async () => {
    if (live.holdRemote) await flush();
    const problem = await window.hud.pickGameFolder();
    if (problem) toast(problem);
  };
  const status = live.log.status;
  return [
    h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Game log' }),
    h('label', { class: 'check' }, on, 'Watch the game log'),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Game folder' }), folder),
    h('button', { class: 'btn small', text: 'Browse…', onclick: () => void pick() }),
    h('div', { class: `note${s.watchLog && status === 'missing' ? ' warn' : ''}`, text: !s.watchLog
      ? 'Off. When on, the Log block shows missions, blueprints, items and fines from the Game.log file in this folder. The file is only read, never changed or sent anywhere.'
      : status === 'missing' ? 'No Game.log in this folder. Pick the LIVE folder inside StarCitizen.' : 'Reading Game.log. The Log block starts again each time the game starts.' }),
    h('div', { class: 'note', text: 'The game log has no aUEC amounts, so the aUEC tab records each rise and fall of your balance from telemetry, while this app is open. Every change is also saved to a file you can open in a spreadsheet.' }),
    h('button', { class: 'btn small', text: 'Show the aUEC file', onclick: () => void window.hud.showWalletFile() }),
  ];
}

/** A plain list of drawings for views that have their own set (Wide key, Slider). */
function simpleLookPicker(it: Placed, looks: { id: string; name: string }[], def: string, note: string): Node {
  const cur = looks.some((l) => l.id === it.opts?.look) ? it.opts!.look! : def;
  const sel = h('select', { 'aria-label': 'Button look' }) as HTMLSelectElement;
  sel.append(...looks.map((l) => h('option', { value: l.id, text: l.name, selected: l.id === cur })));
  sel.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, look: sel.value === def ? undefined : sel.value }; }));
  return h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Button look' }), sel, h('div', { class: 'note', text: note }));
}

/** Which system an ON / OFF key controls. Only systems the game gives a separate action for each way are listed. */
function splitPicker(it: Placed): Node {
  const sel = h('select', { 'aria-label': 'System' }) as HTMLSelectElement;
  const cur = it.opts?.action ?? SPLIT_PAIRS[0]!.id;
  sel.append(...SPLIT_PAIRS.map((p) => h('option', { value: p.id, text: p.label, selected: p.id === cur })));
  sel.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, action: sel.value }; }));
  return h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'System' }), sel,
    h('div', { class: 'note', text: 'Gravity comp, Prox assist and Port locks have no state in the telemetry, so neither half lights for them.' }));
}

function lookPicker(it: Placed): Node {
  const sel = h('select', { 'aria-label': 'Button look' }) as HTMLSelectElement;
  const cur = it.opts?.look ?? 'standard';
  for (const [fam, label] of [['theme', 'Plain'], ['aircraft', 'Aircraft style'], ['space', 'Space style']] as const) {
    const g = h('optgroup', { label });
    for (const l of BUTTON_LOOKS.filter((x) => x.family === fam)) g.append(h('option', { value: l.id, text: l.name, selected: l.id === cur }));
    sel.append(g);
  }
  sel.addEventListener('change', () => setItem(it.uid, (p) => { p.opts = { ...p.opts, look: sel.value === 'standard' ? undefined : sel.value }; }));
  return h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Button look' }), sel,
    h('div', { class: 'note', text: 'Switch to the Lever view for a gear handle, Slider for slide to engage, or Wide key for a big key or lift cover. Small and Strip are compact keys with one design. Guarded switch, Hold ring and Round hold key suit hold-to-confirm actions like eject.' }));
}

/** One row per light state: a colour picker, plus a reset when reset is given. */
function colourRows(p: Palette, own: Partial<Palette> | null, onPick: (k: LightState, c: string) => void, onReset?: (k: LightState) => void): Node {
  return h('div', { class: 'lights' }, ...LIGHT_STATES.map((st) => {
    const input = h('input', { type: 'color', value: p[st.id], 'aria-label': `${st.name} colour` }) as HTMLInputElement;
    input.addEventListener('change', () => { if (isHex(input.value)) onPick(st.id, input.value); });
    const isOwn = own ? isHex(own[st.id]) : false;
    return h('div', { class: 'lightrow', title: st.use }, input,
      h('div', { class: 'lightname' }, h('b', { text: st.name }), h('span', { text: own ? (isOwn ? 'own colour' : 'from global') : st.use })),
      onReset && isOwn ? h('button', { class: 'btn small', text: 'Use global', onclick: () => onReset(st.id) }) : null);
  }));
}

function blockLights(it: Placed): Node[] {
  const own = it.opts?.lights;
  const custom = !!own && Object.keys(own).length > 0;
  const eff = effectivePalette(live.settings.lights?.palette, own);
  const nodes: Node[] = [
    h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Light colours' }),
    h('div', { class: 'seg' },
      h('button', { class: `btn small${custom ? '' : ' on'}`, text: 'Use global', onclick: () => setItem(it.uid, (p) => { if (p.opts) delete p.opts.lights; }) }),
      h('button', { class: `btn small${custom ? ' on' : ''}`, text: 'Custom for this block', onclick: () => { if (!custom) setItem(it.uid, (p) => { p.opts = { ...p.opts, lights: { on: eff.on } }; }); } })),
  ];
  if (custom) {
    nodes.push(colourRows(eff, own!, (k, c) => setItem(it.uid, (p) => { p.opts = { ...p.opts, lights: { ...p.opts?.lights, [k]: c } }; }),
      (k) => setItem(it.uid, (p) => { const l = { ...p.opts?.lights }; delete l[k]; p.opts = { ...p.opts, lights: Object.keys(l).length ? l : undefined }; })));
  } else {
    nodes.push(h('div', { class: 'note', text: 'This block uses the global light colours (General settings, click an empty part of the display).' }));
  }
  return nodes;
}

function lightsSettings(): Node[] {
  const ls = live.settings.lights;
  const pal = effectivePalette(ls?.palette);
  const preset = h('select', { 'aria-label': 'Light colour preset' }) as HTMLSelectElement;
  preset.append(...LIGHT_PRESETS.map((p) => h('option', { value: p.id, text: p.name, selected: ls?.preset === p.id })));
  if (!LIGHT_PRESETS.some((p) => p.id === ls?.preset)) preset.append(h('option', { value: 'custom', text: 'Custom', selected: true }));
  preset.addEventListener('change', () => {
    const p = LIGHT_PRESETS.find((x) => x.id === preset.value);
    if (p) commit((s) => { s.lights = { preset: p.id, palette: { ...p.palette } }; });
  });
  return [
    h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Light colours' }),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Preset' }), preset),
    colourRows(pal, null, (k, c) => commit((s) => { s.lights = { preset: 'custom', palette: { ...pal, [k]: c } }; })),
    h('div', { class: 'note', text: 'Used by every lamp on the HUD. Any block can have its own colours: select it and pick Custom under Light colours.' }),
  ];
}

function alertSettings(): Node[] {
  const setRule = (id: string, patch: Partial<AlertRuleConfig>) => commit((s) => {
    const rule = ALERT_RULES.find((r) => r.id === id)!;
    s.alerts = { ...s.alerts, [id]: { ...ruleConfig(rule, s.alerts), ...patch } };
  });
  const num = (id: string, key: 'a' | 'b', v: number | undefined, label: string, step: number) => {
    const input = h('input', { type: 'number', step, value: v ?? '', placeholder: 'off', 'aria-label': label, style: 'width:76px' }) as HTMLInputElement;
    input.addEventListener('change', () => setRule(id, { [key]: input.value === '' ? undefined : Number(input.value) }));
    return h('label', { class: 'mini' }, h('span', { text: label }), input);
  };
  const nodes: Node[] = [h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Master caution rules' }),
    h('div', { class: 'note', text: 'A rule that trips lights the caution or warning cap and makes it flash. Tap the cap to stop the flashing; it stays lit until the problem clears. Add the Master caution block from the library to see it.' })];
  for (const [where, title] of [['ship', 'Ship'], ['you', 'You']] as const) {
    nodes.push(h('span', { class: 'eyebrow', text: title }));
    for (const rule of ALERT_RULES.filter((r) => r.where === where)) {
      const cfg = ruleConfig(rule, live.settings.alerts);
      const on = h('input', { type: 'checkbox', checked: cfg.enabled }) as HTMLInputElement;
      on.addEventListener('change', () => setRule(rule.id, { enabled: on.checked }));
      const step = rule.unit === '%' || rule.unit === 'm' ? 1 : 0.1;
      const unit = rule.unit ? ` ${rule.unit}` : '';
      const limits = !cfg.enabled ? null
        : rule.kind === 'below' ? h('div', { class: 'row' }, num(rule.id, 'a', cfg.a, `Caution below${unit}`, step), rule.level === 'caution' ? null : num(rule.id, 'b', cfg.b, `Warning below${unit}`, step))
        : rule.kind === 'above' ? h('div', { class: 'row' }, num(rule.id, 'a', cfg.a, `Caution above${unit}`, step), rule.level === 'caution' ? null : num(rule.id, 'b', cfg.b, `Warning above${unit}`, step))
        : rule.kind === 'range' ? h('div', { class: 'row' }, num(rule.id, 'a', cfg.a, `Caution below${unit}`, step), num(rule.id, 'b', cfg.b, `Caution above${unit}`, step))
        : null;
      nodes.push(h('div', { class: 'rule' }, h('label', { class: 'check', title: rule.help }, on, rule.name,
        rule.kind === 'flag' && rule.level ? h('span', { class: `lvl ${rule.level}`, text: rule.level }) : null), limits));
    }
  }
  return nodes;
}

function shipSettings(): Node[] {
  const v = live.frame.vehicle?.state;
  const nodes: Node[] = [h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Ship picture' })];
  const rsiToggle = h('input', { type: 'checkbox', checked: live.settings.rsiHolograms }) as HTMLInputElement;
  rsiToggle.addEventListener('change', () => commit((s) => { s.rsiHolograms = rsiToggle.checked; }));
  nodes.push(h('label', { class: 'check' }, rsiToggle, 'Download ship models from the RSI website'));
  nodes.push(h('div', { class: 'note', text: live.settings.rsiHolograms
    ? 'The app gets each ship\'s model from the holo-viewer on robertsspaceindustries.com the first time you fly it, draws it from above on this PC and keeps the picture here. Nothing is shared.'
    : 'Off. When on, the app gets each ship\'s model from the holo-viewer on robertsspaceindustries.com the first time you fly it and draws the hologram on this PC. These downloads are not an official interface for tools, so it is your choice. Until then the generic ship shape, or your own picture, is used.' }));
  if (!v?.class_name) {
    nodes.push(h('div', { class: 'note', text: 'Sit in a ship to set its picture. You can use your own picture for any ship: a top-down view, nose up, light on a dark or transparent background.' }));
    return nodes;
  }
  const cls = v.class_name;
  const pic = h('div', { class: 'pic' });
  const info = h('div', { class: 'src' });
  const refresh = (a: ShipArt) => {
    currentArt = a;
    pic.replaceChildren(a.url ? h('img', { src: a.url, alt: `${v.name} from above` }) : icon('ship', 48, 'var(--faint)'));
    info.textContent = `${v.name} (${cls}) · ${a.source === 'player' ? 'your picture' : a.source === 'rsi' ? `RSI model${a.note ? `: ${a.note}` : ''}` : a.note ?? 'no picture'}`;
  };
  if (currentArt?.className === cls) refresh(currentArt);
  window.hud.shipArt(cls).then(refresh);
  nodes.push(h('div', { class: 'shipart' }, pic, info));
  nodes.push(h('div', { class: 'row' },
    h('button', { class: 'btn small', text: 'Use my picture…', onclick: async () => { refresh(await window.hud.pickShipImage(cls)); live.resetArt(); } }),
    live.settings.shipImages[cls] ? h('button', { class: 'btn small', text: 'Remove my picture', onclick: async () => { refresh(await window.hud.clearShipImage(cls)); live.resetArt(); } }) : null));

  if (!live.settings.rsiHolograms) return nodes;
  const pick = h('select', { 'aria-label': 'Which RSI ship this is' }) as HTMLSelectElement;
  pick.append(h('option', { value: '', text: 'Match automatically', selected: !live.settings.shipLinks[cls] }));
  const fill = () => {
    for (const s of rsiShips ?? []) if (s.ctm) pick.append(h('option', { value: s.url, text: s.name, selected: live.settings.shipLinks[cls] === s.url }));
  };
  if (rsiShips) fill();
  else window.hud.rsiShips().then((l) => { rsiShips = l; fill(); });
  pick.addEventListener('change', () => commit((s) => {
    if (pick.value) s.shipLinks = { ...s.shipLinks, [cls]: pick.value };
    else { const { [cls]: _x, ...rest } = s.shipLinks; s.shipLinks = rest; }
  }));
  nodes.push(h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'RSI ship model' }), pick));
  return nodes;
}

function deletePage(): void {
  const id = layout().id;
  const rest = live.settings.layouts.filter((l) => l.id !== id);
  commit((s) => { s.layouts = s.layouts.filter((l) => l.id !== id); });
  void openPage(rest[0].id);
}

/** Page order is the order that next and previous go through. */
function movePage(by: 1 | -1): void {
  const id = layout().id;
  commit((s) => {
    const i = s.layouts.findIndex((l) => l.id === id), j = i + by;
    if (j >= 0 && j < s.layouts.length) [s.layouts[i], s.layouts[j]] = [s.layouts[j], s.layouts[i]];
  });
}

function autoPicker(): HTMLElement {
  const sel = h('select', { 'aria-label': 'Open this page by itself' }) as HTMLSelectElement;
  const cur = layout().auto ?? '';
  for (const [value, text] of [['', 'Never'], ['ship', 'When I board a ship'], ['foot', 'When I am on foot']]) sel.append(h('option', { value, text, selected: value === cur }));
  sel.addEventListener('change', () => {
    const id = layout().id, auto = (sel.value || undefined) as PageContext | undefined;
    commit((s) => {
      for (const l of s.layouts) {
        if (l.id === id) l.auto = auto;
        else if (auto && l.auto === auto) delete l.auto;
      }
    });
  });
  return sel;
}

function setFrame(id: string, fn: (f: Frame) => void): void {
  mutateLayout((l) => { const f = l.frames?.find((x) => x.id === id); if (f) fn(f); });
}

function framePanel(f: Frame): Node[] {
  const title = h('input', { type: 'text', value: f.title, maxlength: 24, 'aria-label': 'Frame title' }) as HTMLInputElement;
  title.addEventListener('change', () => setFrame(f.id, (x) => { x.title = title.value.trim() || 'Section'; }));
  const inner = layout().items.filter((it) => frameOf(layout(), it)?.id === f.id).length;
  const cut = layout().items.filter((it) => !frameOf(layout(), it) && it.x < f.x + f.w && f.x < it.x + it.w && it.y < f.y + f.h && f.y < it.y + it.h).length;
  return [
    h('div', { class: 'row between' }, h('span', { class: 'eyebrow accent', text: 'Section frame' }), h('button', { class: 'btn small', text: 'Done', onclick: () => { selectedFrame = null; renderAll(); } })),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Title' }), title),
    themePicker('Frame theme', f.theme, (id) => setFrame(f.id, (x) => { if (id) x.theme = id; else delete x.theme; })),
    h('div', { class: 'note', text: `${f.w} × ${f.h} squares, starting at column ${f.x + 1}, row ${f.y + 1}. ${inner} ${inner === 1 ? 'block sits' : 'blocks sit'} inside and ${inner === 1 ? 'is' : 'are'} drawn a little smaller to make room for the title.` }),
    cut ? h('div', { class: 'note warn', text: `${cut} ${cut === 1 ? 'block crosses' : 'blocks cross'} the frame's edge and ${cut === 1 ? 'is' : 'are'} drawn at full size. Move ${cut === 1 ? 'it' : 'them'} wholly inside or outside.` }) : null,
    h('div', { class: 'row', style: 'margin-top:auto' },
      h('button', { class: 'btn', style: 'flex:1', text: 'Redraw', onclick: () => { removeFrame(f.id); startFrameDraw(); } }),
      h('button', { class: 'btn danger', style: 'flex:1', text: 'Remove frame', onclick: () => { removeFrame(f.id); renderAll(); } })),
  ].filter(Boolean) as Node[];
}

function removeFrame(id: string): void {
  mutateLayout((l) => { l.frames = (l.frames ?? []).filter((x) => x.id !== id); if (!l.frames.length) delete l.frames; });
  selectedFrame = null;
}

function startFrameDraw(): void {
  selected = null; selectedFrame = null; drawingFrame = true;
  renderAll();
  toast('Drag across the squares the frame should cover.');
}

function frameSettings(): Node[] {
  const frames = layout().frames ?? [];
  return [
    h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Section frames' }),
    h('div', { class: 'note', text: 'A titled frame groups blocks, like POWER or GEAR on a cockpit panel. Blocks wholly inside it shrink a little to fit the title.' }),
    h('div', { class: 'row', style: 'flex-wrap:wrap' },
      h('button', { class: `btn small${drawingFrame ? ' on' : ''}`, text: drawingFrame ? 'Drag on the display…' : 'Draw a frame', onclick: () => (drawingFrame ? (drawingFrame = false, renderAll()) : startFrameDraw()) }),
      ...frames.map((f) => h('button', { class: 'btn small', text: f.title, onclick: () => { selectedFrame = f.id; renderAll(); } }))),
  ];
}

/** Shown while blocks on the page have their own theme, which the page theme does not change. */
function ownThemes(): Node[] {
  const n = [...layout().items, ...(layout().frames ?? [])].filter((x) => x.theme).length;
  if (!n) return [];
  return [
    h('div', { class: 'note', text: `${n} ${n === 1 ? 'block or frame has its' : 'blocks and frames have their'} own theme, so the page theme does not change ${n === 1 ? 'it' : 'them'}. Buttons from version 0.3 start this way to keep how they looked.` }),
    h('button', { class: 'btn small', text: 'Use the page theme everywhere', onclick: () => mutateLayout((l) => { for (const x of [...l.items, ...(l.frames ?? [])]) delete x.theme; }) }),
  ];
}

function generalPanel(): Node[] {
  const s = live.settings;
  const host = h('input', { type: 'text', value: s.host, 'aria-label': 'Host' }) as HTMLInputElement;
  const port = h('input', { type: 'number', value: s.port, min: 1, max: 65535, 'aria-label': 'Port' }) as HTMLInputElement;
  const pass = h('input', { type: 'password', value: s.passphrase, placeholder: 'from the game', 'aria-label': 'Passphrase', autocomplete: 'off' }) as HTMLInputElement;
  const save = () => commit((x) => { x.host = host.value.trim() || '127.0.0.1'; x.port = Number(port.value) || 2942; x.passphrase = pass.value; });
  for (const el of [host, port, pass]) el.addEventListener('change', save);
  const acts = h('input', { type: 'checkbox', checked: s.actionsEnabled }) as HTMLInputElement;
  acts.addEventListener('change', () => commit((x) => { x.actionsEnabled = acts.checked; }));

  const nodes: Node[] = [
    ...setupSettings(),
    h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Page' }),
    h('div', { class: 'row', style: 'flex-wrap:wrap' },
      h('button', { class: 'btn small', text: 'Rename page', onclick: () => renamePage(layout().id) }),
      h('button', { class: 'btn small', text: 'Clear page', onclick: () => mutateLayout((l) => { l.items = []; }) }),
      s.layouts.length > 1 ? h('button', { class: 'btn small danger', text: 'Delete page', onclick: deletePage }) : null),
    s.layouts.length > 1 ? h('div', { class: 'row' },
      h('button', { class: 'btn small', text: 'Move left', onclick: () => movePage(-1) }),
      h('button', { class: 'btn small', text: 'Move right', onclick: () => movePage(1) })) : null,
    ...ownThemes(),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Open this page by itself' }), autoPicker()),
    h('div', { class: `note${live.control.autoPages ? '' : ' warn'}`, text: live.control.autoPages
      ? 'The page opens when you board or leave a ship. You can still change page at any time, and your choice stays until you next board or leave.'
      : 'Auto switch is off, so pages only change when you press something. Turn it on next to the page list.' }),
    ...frameSettings(),
    h('span', { class: 'eyebrow accent', style: 'margin-top:8px', text: 'Connection' }),
    window.hud.fake ? h('div', { class: 'note warn', text: 'Demo mode: the data comes from a built-in fake game, not Star Citizen.' }) : null,
    h('div', { class: 'row' }, h('label', { class: 'group', style: 'flex:1' }, h('span', { class: 'eyebrow', text: 'Host' }), host), h('label', { class: 'group', style: 'width:110px' }, h('span', { class: 'eyebrow', text: 'Port' }), port)),
    h('label', { class: 'group' }, h('span', { class: 'eyebrow', text: 'Passphrase' }), pass),
    h('div', { class: 'note', text: 'In Star Citizen: Options › Comms, FOIP, VR & Head Tracking › Game Telemetry. Turn it on and copy the passphrase here.' }),
    h('label', { class: 'check' }, acts, 'Send touch actions to the game'),
    h('div', { class: 'note', text: 'Touch actions also need Game Telemetry Actions turned on in the game. Combat actions are not available.' }),
    ...logSettings(),
    ...lightsSettings(),
    ...alertSettings(),
    h('p', { class: 'hint', text: 'This app is unofficial and independent. It is neither endorsed nor supported by Roberts Space Industries or Cloud Imperium Games.' }),
  ].filter(Boolean) as Node[];
  return nodes;
}

canvas.addEventListener('pointerdown', (e) => {
  const empty = e.target === canvas || (e.target as HTMLElement).classList.contains('gridcell');
  if (drawingFrame) return void drawFrame(e);
  if (empty) { selected = null; selectedFrame = null; renderAll(); }
});

/** Drag from one square to another to draw a frame over them. Slots are ignored while drawing. */
function drawFrame(e: PointerEvent): void {
  e.preventDefault();
  e.stopPropagation();
  const l = layout();
  // the square under the pointer (cellAt rounds to the nearest square for dropping blocks, which is not what a drag across squares wants)
  const under = (cx: number, cy: number) => {
    const r = canvas.getBoundingClientRect();
    return { x: Math.floor(((cx - r.left) / scale - PAD) / (CELL + GAP)), y: Math.floor(((cy - r.top) / scale - PAD) / (CELL + GAP)) };
  };
  const clamp = (c: { x: number; y: number }) => ({ x: Math.max(0, Math.min(l.cols - 1, c.x)), y: Math.max(0, Math.min(l.rows - 1, c.y)) });
  const a = clamp(under(e.clientX, e.clientY));
  let rect = { ...a, w: 1, h: 1 };
  const ok = () => frameFits(l.frames ?? [], rect, l.cols, l.rows);
  ghost(rect, ok());
  canvas.setPointerCapture(e.pointerId);
  const move = (ev: PointerEvent) => {
    const b = clamp(under(ev.clientX, ev.clientY));
    rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
    ghost(rect, ok());
  };
  const up = () => {
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    ghost(null);
    drawingFrame = false;
    if (!ok()) { toast('Frames cannot overlap each other.'); renderAll(); return; }
    const f: Frame = { id: newUid(), title: 'Section', ...rect };
    mutateLayout((x) => { x.frames = [...(x.frames ?? []), f]; });
    selectedFrame = f.id;
    renderAll();
  };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
}
addEventListener('keydown', (e) => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !(e.target instanceof HTMLInputElement)) removeSelected(selected);
});

// ---------- loop ----------

let lastVehicle = '';
function renderAll(): void {
  canvas.classList.toggle('drawing', drawingFrame);
  renderBar();
  renderLink();
  renderPanel();
  drawCanvas();
  layoutCanvas();
}

let queued = false;
let lastControl = live.control;
let lastLog = live.log.status;
let lastSync = !!live.sync;
live.onChange(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    renderLink();
    drawCanvas();
    if (live.control !== lastControl) {
      const auto = live.control.autoPages !== lastControl.autoPages;
      lastControl = live.control;
      if (!$('pages').querySelector('input')) renderBar(); // not while a page is being renamed
      if (auto && !selected) renderPanel();
    }
    if (live.log.status !== lastLog) { lastLog = live.log.status; renderPanel(); }
    if (!!live.sync !== lastSync) { lastSync = !!live.sync; renderPanel(); }
    const v = live.frame.vehicle?.state?.class_name ?? '';
    if (v !== lastVehicle) { lastVehicle = v; renderPanel(); }
  });
});
window.hud.onSettings(async () => { displays = await window.hud.listDisplays(); renderAll(); });
addEventListener('resize', layoutCanvas);
renderLibrary();
renderAll();
