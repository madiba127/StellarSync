import type { AlertLevel } from '../../shared/alerts';
import { HOLD_TO_CONFIRM, findView } from '../../shared/blocks';
import { commandFromAct } from '../../shared/control';
import { frameOf, frameTheme, gridPx, placeInFrame, type Placed } from '../../shared/layout';
import { effectivePalette } from '../../shared/lights';
import { frameHtml } from '../looks';
import { CONFIRM_HOLD_MS, Live, cellLeft } from '../live';

const live = await new Live().init();
const grid = document.getElementById('grid')!;
const status = document.getElementById('status')!;
const cells = new Map<string, { el: HTMLElement; html: string }>();
let layoutKey = '';


function fit(): void {
  const l = live.layout;
  const { width, height } = gridPx(l.cols, l.rows);
  grid.style.width = `${width}px`;
  grid.style.height = `${height}px`;
  grid.style.transform = `scale(${Math.min(innerWidth / width, innerHeight / height)})`;
}

function build(): void {
  const l = live.layout;
  grid.replaceChildren();
  cells.clear();
  const accent = effectivePalette(live.settings.lights?.palette).warning;
  grid.insertAdjacentHTML('beforeend', (l.frames ?? []).map((f) => frameHtml(f, accent, frameTheme(f, l))).join(''));
  for (const it of l.items) {
    const el = document.createElement('div');
    el.className = 'cell';
    const fr = frameOf(l, it);
    const at = fr ? placeInFrame(fr, it) : { left: cellLeft(it.x), top: cellLeft(it.y), scale: 1 };
    el.style.left = `${at.left}px`;
    el.style.top = `${at.top}px`;
    if (at.scale !== 1) { el.style.transformOrigin = '0 0'; el.style.transform = `scale(${at.scale})`; }
    const def = findView(it.block, it.view)?.def;
    if (def?.action && it.opts?.action) {
      if (it.view === 'slide') wireSlide(el, it);
      else wireAction(el, it);
    } else if (def?.zones) wireZones(el, it.uid);
    grid.append(el);
    cells.set(it.uid, { el, html: '' });
  }
  fit();
}

function flash(el: HTMLElement, cls: 'pending' | 'fail'): void {
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), cls === 'fail' ? 900 : 300);
}

async function fire(el: HTMLElement, action: string, holdMs?: number): Promise<void> {
  flash(el, 'pending');
  const r = await window.hud.trigger(action, holdMs);
  if (r.status !== 'TRIGGER_GAME_ACTION_STATUS_OK') {
    flash(el, 'fail');
    showStatus(r.message || r.status.replace('TRIGGER_GAME_ACTION_STATUS_', '').replace(/_/g, ' ').toLowerCase(), 2500);
  }
}

/** A single-action button: tap, or hold for actions the game wants confirmed. */
function wireAction(el: HTMLElement, it: Placed): void {
  el.classList.add('action');
  const action = it.opts!.action!;
  let timer: number | undefined;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!HOLD_TO_CONFIRM.has(action)) return void fire(el, action, it.opts?.holdMs);
    el.style.setProperty('--hold', `${CONFIRM_HOLD_MS}ms`);
    if (!el.querySelector('.hold')) el.insertAdjacentHTML('beforeend', '<div class="hold"></div>');
    el.classList.add('holding');
    timer = window.setTimeout(() => { el.classList.remove('holding'); void fire(el, action, it.opts?.holdMs); }, CONFIRM_HOLD_MS);
  });
  const cancel = () => { clearTimeout(timer); el.classList.remove('holding'); };
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
}

/** Slide to engage: drag the thumb all the way across to send the action. */
function wireSlide(el: HTMLElement, it: Placed): void {
  el.classList.add('action');
  const action = it.opts!.action!;
  let startX = 0, track = 1, done = false, id = -1;
  const set = (v: number) => el.style.setProperty('--slide', v.toFixed(3));
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const r = el.getBoundingClientRect();
    track = (r.width * 292) / 412;
    startX = e.clientX;
    done = false;
    id = e.pointerId;
    el.setPointerCapture(id);
    el.classList.add('sliding');
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id || done) return;
    const v = Math.max(0, Math.min(1, (e.clientX - startX) / track));
    set(v);
    if (v >= 0.97) { done = true; void fire(el, action, it.opts?.holdMs); }
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    el.classList.remove('sliding');
    setTimeout(() => set(0), done ? 600 : 0);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

/** Blocks with several touch zones: log tabs, rank plans, annunciator capsules, mode selectors, page switches and master caution caps. */
function wireZones(el: HTMLElement, uid: string): void {
  el.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    const ack = t.closest<HTMLElement>('[data-ack]');
    if (ack) { e.preventDefault(); live.ack(ack.dataset.ack as AlertLevel); return; }
    const zone = t.closest<HTMLElement>('[data-act]');
    if (!zone?.dataset.act) return;
    e.preventDefault();
    if (live.tapLog(uid, zone.dataset.act)) return;
    const sync = live.tapSync(uid, zone.dataset.act);
    if (sync) {
      if (sync.command) { flash(el, 'pending'); void window.hud.sync(sync.command).then((problem) => { if (problem) showStatus(problem, 2500); }); }
      return;
    }
    const cmd = commandFromAct(zone.dataset.act);
    if (cmd) void window.hud.control(cmd).then((problem) => { if (problem) showStatus(problem, 2500); });
    else void fire(el, zone.dataset.act);
  });
}

let statusTimer: number | undefined;
let statusSticky = '';
function showStatus(text: string, ms?: number): void {
  clearTimeout(statusTimer);
  status.textContent = text;
  status.hidden = !text;
  if (ms) statusTimer = window.setTimeout(() => showStatus(statusSticky), ms);
}

let queued = false;
function draw(): void {
  queued = false;
  const l = live.layout;
  const key = JSON.stringify([l.id, l.cols, l.rows, l.items.map((i) => [i.uid, i.x, i.y, i.w, i.h, i.opts?.action]), l.frames, live.settings.lights?.palette.warning, l.theme]);
  if (key !== layoutKey) { layoutKey = key; build(); }
  const ctx = live.ctx();
  for (const it of l.items) {
    const c = cells.get(it.uid)!;
    // leave a button alone while it is held or slid, so its CSS transition keeps running
    if (c.el.classList.contains('holding') || c.el.classList.contains('sliding')) continue;
    const html = live.html(it, l, ctx);
    if (html !== c.html) {
      const hold = c.el.querySelector('.hold');
      c.el.innerHTML = html;
      if (hold) c.el.append(hold);
      c.html = html;
    }
  }
  const s = live.link;
  const sticky = s.status === 'connected' ? '' : s.message || (s.status === 'connecting' ? 'Connecting to the game…' : 'Not connected');
  if (sticky !== statusSticky) { statusSticky = sticky; if (!statusTimer || status.textContent === '') showStatus(sticky); }
}

live.onChange(() => {
  if (!queued) { queued = true; requestAnimationFrame(draw); }
});
addEventListener('resize', fit);
draw();
