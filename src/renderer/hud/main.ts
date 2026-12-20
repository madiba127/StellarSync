import fallback from '../../shared/actions-fallback.json';
import { gridPx, type Placed } from '../../shared/layout';
import { CONFIRM_HOLD_MS, Live, cellLeft } from '../live';

const live = await new Live().init();
const grid = document.getElementById('grid')!;
const status = document.getElementById('status')!;
const cells = new Map<string, { el: HTMLElement; html: string }>();
let layoutKey = '';

const confirmNeeded = new Set((fallback as { name: string; hold_to_confirm: boolean }[]).filter((a) => a.hold_to_confirm).map((a) => a.name));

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
  for (const it of l.items) {
    const el = document.createElement('div');
    el.className = 'cell';
    el.style.left = `${cellLeft(it.x)}px`;
    el.style.top = `${cellLeft(it.y)}px`;
    if (it.block === 'action' && it.opts?.action) wireAction(el, it);
    grid.append(el);
    cells.set(it.uid, { el, html: '' });
  }
  fit();
}

function wireAction(el: HTMLElement, it: Placed): void {
  el.classList.add('action');
  const action = it.opts!.action!;
  const needsHold = confirmNeeded.has(action);
  let timer: number | undefined;
  const flash = (cls: 'pending' | 'fail') => {
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), cls === 'fail' ? 900 : 300);
  };
  const fire = async () => {
    flash('pending');
    const r = await window.hud.trigger(action, it.opts?.holdMs);
    if (r.status !== 'TRIGGER_GAME_ACTION_STATUS_OK') {
      flash('fail');
      showStatus(r.message || r.status.replace('TRIGGER_GAME_ACTION_STATUS_', '').replace(/_/g, ' ').toLowerCase(), 2500);
    }
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!needsHold) return void fire();
    el.style.setProperty('--hold', `${CONFIRM_HOLD_MS}ms`);
    if (!el.querySelector('.hold')) el.insertAdjacentHTML('beforeend', '<div class="hold"></div>');
    el.classList.add('holding');
    timer = window.setTimeout(() => { el.classList.remove('holding'); void fire(); }, CONFIRM_HOLD_MS);
  });
  const cancel = () => { clearTimeout(timer); el.classList.remove('holding'); };
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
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
  const key = JSON.stringify([l.id, l.cols, l.rows, l.items.map((i) => [i.uid, i.x, i.y, i.w, i.h, i.opts?.action])]);
  if (key !== layoutKey) { layoutKey = key; build(); }
  const ctx = live.ctx();
  for (const it of l.items) {
    const c = cells.get(it.uid)!;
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
