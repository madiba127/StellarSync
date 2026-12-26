import { commandFromAct } from '../shared/control';
import type { BlockModel } from '../shared/blocks';
import type { LightState } from '../shared/lights';
import { CELL, FULL, GAP, frameBox, type Frame, type ThemeName } from '../shared/layout';
import { skinVars } from './skin';

/**
 * Drawings for the aircraft-style and space-style buttons, the master caution caps, the annunciator
 * panel and the mode selector. Lamp colours come from CSS custom properties (--l-on, --l-caution, ...)
 * set on the block root, and surfaces, edges and lettering from --s-* set by the theme, so the global palette and per-block colours apply without redrawing logic.
 * Touch zones carry data-act (a game action) or data-ack (acknowledge a master cap).
 */

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const L = (s: LightState) => `var(--l-${s})`;
const glow = (s: LightState, pct = 60) => `color-mix(in srgb,var(--l-${s}) ${pct}%,transparent)`;
const lit = (s: LightState | undefined): s is Exclude<LightState, 'off'> => !!s && s !== 'off';
const icon = (name: string | undefined, px: number, color: string, extra = '') =>
  name ? `<span class="ic i-${esc(name)}" style="width:${px}px;height:${px}px;color:${color};${extra}"></span>` : '';
const upper = (s: unknown) => esc(String(s ?? '').toUpperCase());

export const SCREWS = '<span class="lk-screws"><span class="lk-screw" style="left:8px;top:8px"></span><span class="lk-screw" style="right:8px;top:8px"></span><span class="lk-screw" style="left:8px;bottom:8px"></span><span class="lk-screw" style="right:8px;bottom:8px"></span></span>';
const CHROME = (id: string) => `<defs><linearGradient id="chr${id}" x1="0" x2="1"><stop offset="0" stop-color="#8d969d"/><stop offset=".45" stop-color="#f4f7f9"/><stop offset="1" stop-color="#6c747b"/></linearGradient><radialGradient id="ball${id}" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#c3cacf"/><stop offset="1" stop-color="#5c646b"/></radialGradient></defs>`;

function nut(cx: number, cy: number, r = 24): string {
  const pts = [0, 60, 120, 180, 240, 300].map((a) => `${(cx + r * Math.cos((a * Math.PI) / 180)).toFixed(1)},${(cy + r * Math.sin((a * Math.PI) / 180)).toFixed(1)}`).join(' ');
  return `<polygon points="${pts}" fill="#2c3237" stroke="#4d555c" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="13" fill="#0b0d0f"/>`;
}
function bat(id: string, cx: number, cy: number, up: boolean, len = 56): string {
  const tip = up ? cy - len : cy + len;
  return `<path d="M${cx - 7} ${cy} L${cx - 4} ${tip} L${cx + 4} ${tip} L${cx + 7} ${cy} Z" fill="url(#chr${id})"/><circle cx="${cx}" cy="${tip}" r="10" fill="url(#ball${id})"/>`;
}
const led = (s: LightState | undefined, css: string, cls = '') =>
  `<span class="lk-led ${cls}" style="${css};background:${lit(s) ? L(s) : L('off')};${lit(s) ? `box-shadow:0 0 10px ${glow(s)}` : ''}"></span>`;

/** Space-style surface. The --s-* values come from the theme (skin.ts); without them a look keeps its own colours. */
const NAVY = 'background:var(--s-bg,#061420);border:var(--s-bw,1px) solid var(--s-bd,#17344a);border-radius:var(--s-rad,6px)';

/** Root wrapper for a button drawing. */
function root(look: string, w: number, h: number, inner: string, b: BlockModel, extra = ''): string {
  const act = b.act ? ` data-act="${esc(b.act)}"${b.hold ? ' data-hold=""' : ''}` : '';
  return `<div class="blk lk lk-${esc(look)}${b.idle ? ' idle' : ''}"${act} style="width:${w}px;height:${h}px;${extra}">${inner}</div>`;
}

/** cols × rows are grid cells; cw and ch are the same in standard blocks. */
export function renderLook(b: BlockModel, cols: number, rows: number, uid: string): string {
  const w = cols * CELL + (cols - 1) * GAP;
  const h = rows * CELL + (rows - 1) * GAP;
  const cw = cols / FULL, ch = rows / FULL;
  switch (b.kind) {
    case 'button': return button(b, w, h, uid);
    case 'master': return master(b, w, h, cw, ch);
    case 'panel': return panel(b, w, h);
    case 'selector': return selector(b, w, h);
    case 'alerts': return alerts(b, w, h, ch);
    case 'pagekey': return pageKey(b, w, h);
    case 'instruments': return instruments(b, w, h);
    case 'bank': return bank(b, w, h, uid);
    default: return '';
  }
}

/** What a small key (one cell) or strip (two cells wide) shows: lamp bar, icon, name and state. */
function small(b: BlockModel, w: number, h: number): string {
  const s = b.light;
  const c = lit(s) ? L(s) : 'var(--s-ico,#c9d2d8)';
  const name = upper(b.label), state = b.value ? upper(b.hold ? 'HOLD' : b.value) : '';
  const bar = `<span class="lk-pkbar" style="top:8px;height:4px;${lit(s) ? `background:${L(s)};box-shadow:0 0 8px ${glow(s)}` : 'background:var(--s-dim,#4a545c)'}"></span>`;
  const word = state ? `<span class="lk-smstate" style="color:${lit(s) ? L(s) : 'var(--s-mut,#8b959d)'}">${state}</span>` : '';
  if (w > h) return `${bar}<span class="lk-smrow">${icon(b.icon, 38, c)}<span class="lk-smtxt"><span class="lk-smname" style="font-size:${name.length > 8 ? 14 : 18}px">${name}</span>${word}</span></span>`;
  return `${bar}<span class="lk-smcol">${icon(b.icon, word ? 26 : 34, c)}<span class="lk-smname" style="font-size:${name.length > 7 ? 10 : 13}px${/ /.test(name) ? ';white-space:normal;max-height:2.2em' : ''}">${name}</span>${word}</span>`;
}

function button(b: BlockModel, w: number, h: number, uid: string): string {
  const [onWord, offWord] = b.legend ?? ['ON', 'OFF'];
  const id = esc(uid);
  const s = b.light;
  const label = upper(b.label);
  const value = upper(b.value);
  switch (b.look) {
    case 'small':
    case 'strip': return root(b.look, w, h, small(b, w, h), b, 'border-radius:var(--s-rad,10px)');
    case 'toggle': {
      const up = b.state === 'on';
      return root('toggle', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>${led(s, 'left:34px;top:70px')}
        <div class="lk-leg" style="left:52px;top:69px;font-size:${onWord.length > 3 ? 14 : 16}px">${onWord}</div><div class="lk-leg" style="left:${offWord.length > 3 ? 32 : 52}px;top:150px;font-size:${offWord.length > 3 ? 14 : 16}px">${offWord}</div>
        <svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">${CHROME(id)}${nut(132, 112)}${bat(id, 132, 112, up)}</svg>`, b, 'border-radius:var(--s-rad,14px)');
    }
    case 'korry': {
      const word = lit(s) ? `color:${L(s)};text-shadow:0 0 10px ${glow(s)},0 0 2px ${L(s)}` : 'color:#39424a';
      return root('korry', w, h, `${SCREWS}<div class="lk-glass" style="left:24px;top:26px;width:152px;height:148px;border-radius:8px;flex-direction:column;background:color-mix(in srgb,${L('off')} 40%,#0a0c0e)">
        <div class="lk-half" style="font-size:${label.length > 9 ? 18 : 24}px;color:${lit(s) ? '#e6ecef' : '#7d878f'};border-bottom:2px solid #1c2125">${label}</div>
        <div class="lk-half" style="font-size:${value.length > 6 ? 22 : 30}px;${word}">${value}</div></div>`, b, 'border-radius:var(--s-rad,14px)');
    }
    case 'guarded': {
      const hz = `<defs><pattern id="hz${id}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="#c42121"/><rect width="8" height="16" fill="#e8c21c"/></pattern></defs>`;
      return root('guarded', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>
        <span class="lk-led lk-armlamp" style="left:34px;top:74px"></span>
        <div class="lk-leg lk-safe" style="left:30px;top:96px;font-size:15px;color:var(--s-mut,#8b959d)">SAFE</div>
        <div class="lk-leg lk-armed" style="left:30px;top:96px;font-size:15px;color:${L('armed')}">ARMED</div>
        <svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">${CHROME(id)}${hz}${nut(132, 118)}
          <g class="lk-handle-down">${bat(id, 132, 118, false, 36)}</g><g class="lk-handle-up">${bat(id, 132, 118, true)}</g>
          <g class="lk-cover-closed"><rect x="96" y="58" width="72" height="104" rx="8" fill="url(#hz${id})" stroke="#2a0a0a" stroke-width="3" opacity=".93"/><rect x="96" y="58" width="72" height="12" rx="4" fill="#7a1717"/></g>
          <g class="lk-cover-open"><rect x="96" y="40" width="72" height="20" rx="5" fill="url(#hz${id})" stroke="#2a0a0a" stroke-width="3"/></g></svg>`, b, 'border-radius:var(--s-rad,14px)');
    }
    case 'rocker': {
      const on = b.state === 'on';
      const raised = 'background:linear-gradient(180deg,#30363c,#1d2125)', pressed = 'background:linear-gradient(180deg,#121518,#1c2024)';
      return root('rocker', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>
        <span style="position:absolute;left:60px;top:46px;width:80px;height:8px;border-radius:4px;background:${lit(s) ? L(s) : L('off')};${lit(s) ? `box-shadow:0 0 12px ${glow(s)}` : ''}"></span>
        <div style="position:absolute;left:52px;top:64px;width:96px;height:116px;border-radius:10px;border:3px solid #050607;overflow:hidden;display:flex;flex-direction:column">
        <div class="lk-half" style="font-size:18px;color:#e3e9ed;${on ? pressed : raised};border-bottom:2px solid #050607">${onWord}</div>
        <div class="lk-half" style="font-size:18px;color:#e3e9ed;${on ? raised : pressed}">${offWord}</div></div>`, b, 'border-radius:var(--s-rad,14px)');
    }
    case 'lever': {
      const knobY = s === 'moving' ? 262 : b.state === 'on' ? 340 : 178;
      const lamp = (x: number, y: number, t: string) => `<div class="lk-lamp" style="left:${x}px;top:${y}px;${lit(s) ? `background:${L(s)};box-shadow:0 0 14px ${glow(s)};color:#0b0e10` : `background:${L('off')};color:#59636b`}">${t}</div>`;
      // the handle hangs down when on; DN fits the slot better than DOWN
      const leg = (t: string, top: number) => `<div class="lk-leg" style="left:${t.length > 5 ? 16 : t.length > 3 ? 24 : 28}px;top:${top}px;font-size:${t.length > 3 ? 13 : 16}px">${t === 'DOWN' ? 'DN' : t}</div>`;
      return root('lever', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>${lamp(80, 46, 'N')}${lamp(34, 88, 'L')}${lamp(126, 88, 'R')}
        ${leg(offWord, 170)}${leg(onWord, 332)}
        <svg width="200" height="412" viewBox="0 0 200 412" class="lk-abs" aria-hidden="true">${CHROME(id)}
          <rect x="88" y="160" width="24" height="200" rx="12" fill="#07090a" stroke="#3a4248" stroke-width="2"/>
          <rect x="94" y="${Math.min(knobY, 262)}" width="12" height="${Math.abs(knobY - 262)}" fill="url(#chr${id})"/>
          <circle cx="100" cy="${knobY}" r="30" fill="#e9edf0" stroke="#9aa3aa" stroke-width="3"/>
          <circle cx="100" cy="${knobY}" r="30" fill="none" stroke="#5d666d" stroke-width="7" stroke-dasharray="4 5" opacity=".55"/>
          <circle cx="100" cy="${knobY}" r="13" fill="#c9d0d5"/></svg>
        <div class="lk-leg" style="left:0;right:0;top:374px;text-align:center;font-size:15px;color:${lit(s) ? L(s) : 'var(--s-mut,#8b959d)'}">${value}</div>`, b, 'border-radius:var(--s-rad,14px)');
    }
    case 'hex': {
      const c = lit(s) ? L(s) : 'var(--s-dim,#2b4c63)';
      return root('hex', w, h, `<svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" style="${lit(s) ? `filter:drop-shadow(0 0 8px ${glow(s)})` : ''}" aria-hidden="true">
        <polygon points="100,16 156,48 156,112 100,144 44,112 44,48" fill="${lit(s) ? glow(s, 15) : 'none'}" stroke="${c}" stroke-width="3"/>
        <polygon points="100,28 146,54 146,106 100,132 54,106 54,54" fill="none" stroke="${c}" stroke-width="1" opacity=".5"/></svg>
        ${icon(b.icon, 52, lit(s) ? L(s) : 'var(--s-ico,#4d6f86)', 'position:absolute;left:74px;top:54px')}
        <div class="lk-nm" style="top:156px">${label}</div><div class="lk-vl" style="top:176px;color:${lit(s) ? L(s) : 'var(--s-mut,#7ea0b6)'}">${value}</div>`, b, NAVY);
    }
    case 'bracket': {
      const c = lit(s) ? L(s) : 'var(--s-dim,#2b4c63)';
      const corner = (pos: string, sides: string) => `<span style="position:absolute;${pos};width:34px;height:34px;${sides.split(' ').map((sd) => `border-${sd}:3px solid ${c}`).join(';')}"></span>`;
      return root('bracket', w, h, `${corner('left:16px;top:16px', 'left top')}${corner('right:16px;top:16px', 'right top')}${corner('left:16px;bottom:16px', 'left bottom')}${corner('right:16px;bottom:16px', 'right bottom')}
        ${icon(b.icon, 60, lit(s) ? L(s) : 'var(--s-ico,#4d6f86)', `position:absolute;left:70px;top:46px;${lit(s) ? `filter:drop-shadow(0 0 8px ${glow(s)})` : ''}`)}
        <div class="lk-nm" style="top:122px">${label}</div><div class="lk-vl" style="top:144px;color:${lit(s) ? L(s) : 'var(--s-mut,#7ea0b6)'}">${value}</div>`, b,
        `background:var(--s-face,#061420)${lit(s) ? ` repeating-linear-gradient(0deg,${glow(s, 15)} 0 2px,transparent 2px 6px)` : ''};border:var(--s-bw,1px) solid var(--s-bd,#17344a);border-radius:var(--s-rad,6px)`);
    }
    case 'orbit': {
      const c = lit(s) ? L(s) : 'var(--s-dim,#2b4c63)';
      const spin = s === 'moving';
      return root('orbit', w, h, `<svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" style="${lit(s) ? `filter:drop-shadow(0 0 6px ${glow(s)})` : ''}" aria-hidden="true">
        <circle cx="100" cy="96" r="66" fill="none" stroke="var(--s-well,#12293a)" stroke-width="10"/>
        <g class="${spin ? 'lk-spin' : ''}"><circle cx="100" cy="96" r="66" fill="none" stroke="${c}" stroke-width="6" stroke-dasharray="${spin ? '60 30' : '125 12'}" stroke-linecap="round"/></g>
        <circle cx="100" cy="96" r="52" fill="none" stroke="${c}" stroke-width="1" opacity=".5"/><circle cx="100" cy="30" r="5" fill="${c}"/></svg>
        ${icon(b.icon, 52, lit(s) ? L(s) : 'var(--s-ico,#4d6f86)', 'position:absolute;left:74px;top:56px')}
        <div class="lk-nm" style="top:114px;font-size:12px">${label}</div><div class="lk-vl" style="top:174px;color:${lit(s) ? L(s) : 'var(--s-mut,#7ea0b6)'}">${value}</div>`, b, NAVY);
    }
    case 'plate': {
      const clip = 'clip-path:polygon(22px 0,100% 0,100% calc(100% - 22px),calc(100% - 22px) 100%,0 100%,0 22px)';
      return root('plate', w, h, `<div style="position:absolute;inset:0;background:var(--s-bd,#17344a);${clip}"></div><div style="position:absolute;inset:1px;background:var(--s-bg,linear-gradient(160deg,#0c2333,#061420));${clip}"></div>
        ${icon(b.icon, 40, lit(s) ? L(s) : 'var(--s-ico,#4d6f86)', 'position:absolute;left:22px;top:24px')}
        <div style="position:absolute;left:22px;right:22px;top:96px;font:700 17px/1 var(--s-lf,Montserrat),sans-serif;letter-spacing:.12em;color:var(--s-lbl,#eaf6ff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${label}</div>
        <div style="position:absolute;left:22px;top:122px;font:600 24px/1 'Bai Jamjuree',sans-serif;color:${lit(s) ? L(s) : 'var(--s-mut,#7ea0b6)'}">${value}</div>
        <span style="position:absolute;left:22px;right:30px;bottom:20px;height:6px;border-radius:3px;background:${lit(s) ? L(s) : 'var(--s-well,#16303f)'};${lit(s) ? `box-shadow:0 0 14px ${glow(s)}` : ''}"></span>`, b);
    }
    case 'capsule': {
      const fill = b.state === 'on' && s !== 'moving' ? 112 : s === 'moving' ? 56 : 0;
      const c = lit(s) ? L(s) : 'var(--s-dim,#2b4c63)';
      return root('capsule', w, h, `<div style="position:absolute;left:30px;top:24px;width:44px;height:130px;border-radius:22px;border:2px solid ${c};background:var(--s-well,#030c13);overflow:hidden;box-sizing:border-box;${lit(s) ? `box-shadow:0 0 18px ${glow(s)}` : ''}">
        <div style="position:absolute;left:6px;right:6px;bottom:7px;height:${fill}px;border-radius:16px;background:${c}"></div></div>
        ${icon(b.icon, 56, lit(s) ? L(s) : 'var(--s-ico,#4d6f86)', 'position:absolute;left:100px;top:34px')}
        <div style="position:absolute;left:92px;right:8px;top:104px;font:700 15px/1 var(--s-lf,Montserrat),sans-serif;letter-spacing:.1em;color:var(--s-lbl,#eaf6ff);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${label}</div>
        <div style="position:absolute;left:92px;top:128px;font:600 13px/1 'JetBrains Mono',monospace;letter-spacing:.1em;color:${lit(s) ? L(s) : 'var(--s-mut,#7ea0b6)'}">${value}</div>`, b, NAVY);
    }
    case 'holdring': {
      const circ = (2 * Math.PI * 64).toFixed(1);
      return root('holdring', w, h, `<svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">
        <circle cx="100" cy="94" r="64" fill="none" stroke="var(--s-well,#12293a)" stroke-width="10"/>
        <circle class="lk-ring" cx="100" cy="94" r="64" fill="none" stroke="${L('armed')}" stroke-width="10" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" transform="rotate(-90 100 94)" stroke-linecap="round" style="--circ:${circ}"/>
        <circle cx="100" cy="94" r="48" fill="var(--s-face,#0a1c29)" stroke="var(--s-dim,#1f3d52)" stroke-width="2"/></svg>
        <div class="lk-nm" style="top:${label.length > 9 ? 76 : 86}px;font-size:13px;letter-spacing:.06em;padding:0 56px;white-space:normal;line-height:1.2">${label}</div>
        <div class="lk-vl" style="top:176px;color:var(--s-mut,#7ea0b6)">${b.hold ? 'HOLD' : value}</div>`, b, NAVY);
    }
    case 'slide': {
      const chev = [0, 1, 2, 3].map((i) => `<path d="M${150 + i * 34} 104 l14 14 l-14 14" fill="none" stroke="var(--slide-c)" stroke-width="4" opacity="${(0.35 + i * 0.2).toFixed(2)}"/>`).join('');
      return root('slide', w, h, `<div class="lk-nm" style="top:26px;text-align:left;left:24px">${label}</div>
        <div class="lk-vl" style="top:28px;left:auto;right:24px;text-align:right;color:var(--slide-c)">SLIDE TO ${label}</div>
        <svg width="412" height="200" viewBox="0 0 412 200" class="lk-abs" aria-hidden="true">
          <rect x="20" y="78" width="372" height="80" rx="40" fill="var(--s-well,#030c13)" stroke="var(--slide-c)" stroke-width="2"/>
          <rect class="lk-slide-fill" x="20" y="78" height="80" rx="40" fill="${glow('armed', 33)}"/>${chev}
          <g class="lk-thumb"><circle cx="60" cy="118" r="32" fill="var(--s-face,#0c2333)" stroke="var(--slide-c)" stroke-width="3"/><path d="M52 106 l12 12 l-12 12" fill="none" stroke="var(--s-txt,#eaf6ff)" stroke-width="4"/></g></svg>`, b, NAVY);
    }
    case 'eject': {
      return root('eject', w, h, `<div class="lk-tag" style="background:${L('warning')}">${label}</div>
        <svg width="412" height="200" viewBox="0 0 412 200" class="lk-abs" aria-hidden="true">
          <rect x="20" y="78" width="372" height="80" rx="40" fill="#1a0b0b" stroke="${L('warning')}" stroke-width="3" stroke-dasharray="10 6" style="filter:drop-shadow(0 0 8px ${glow('warning', 50)})"/>
          <rect class="lk-slide-fill" x="20" y="78" height="80" rx="40" fill="${glow('warning', 30)}"/>
          <g class="lk-thumb"><circle cx="60" cy="118" r="32" fill="#c42121" stroke="#ff8a80" stroke-width="2"/><path d="M48 124 h24 M50 118 l10 -12 l10 12 z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></g></svg>
        <div class="lk-ejtxt">SLIDE TO ${label} ›</div>`, b, 'background:var(--s-bg,#16191c);border-radius:var(--s-rad,14px)');
    }
    case 'round': {
      const circ = (2 * Math.PI * 74).toFixed(1);
      const ticks = Array.from({ length: 30 }, (_, i) => {
        const a = (i * 12 * Math.PI) / 180;
        return `<line x1="${(100 + 88 * Math.cos(a)).toFixed(1)}" y1="${(100 + 88 * Math.sin(a)).toFixed(1)}" x2="${(100 + 94 * Math.cos(a)).toFixed(1)}" y2="${(100 + 94 * Math.sin(a)).toFixed(1)}" stroke="var(--s-dim,#4a525a)" stroke-width="3"/>`;
      }).join('');
      const c = lit(s) ? L(s) : 'var(--s-ico,#e0a060)';
      return root('round', w, h, `<svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">${ticks}
        <defs><radialGradient id="rg${id}" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#2c2620"/><stop offset="1" stop-color="#14110e"/></radialGradient></defs>
        <circle cx="100" cy="100" r="74" fill="var(--s-face,url(#rg${id}))" stroke="${lit(s) ? L(s) : 'var(--s-dim,#3a424a)'}" stroke-width="3"/>
        <circle class="lk-ring" cx="100" cy="100" r="74" fill="none" stroke="${L('armed')}" stroke-width="6" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" transform="rotate(-90 100 100)" stroke-linecap="round"/></svg>
        ${icon(b.icon, 36, c, 'position:absolute;left:82px;top:46px')}
        <div class="lk-nm" style="top:94px;padding:0 40px;font-size:${label.length > 9 ? 13 : 17}px">${label}</div>
        <div class="lk-vl" style="top:122px;color:${c}">${b.hold ? 'HOLD' : value}</div>`, b, 'background:var(--s-bg,#121518);border:0;border-radius:50%;box-shadow:none');
    }
    case 'bigkey':
    case 'hazard': {
      const hz = b.look === 'hazard';
      const bar = lit(s) ? `background:${L(s)};box-shadow:0 0 10px ${glow(s)}` : 'background:var(--s-dim,#4a545c)';
      return root(b.look, w, h, `${hz ? '<div class="lk-hzframe"></div><div class="lk-hzinner"></div>' : ''}
        <span class="lk-pkbar" style="top:${hz ? 24 : 14}px;width:60%;${bar}"></span>
        ${icon(b.icon, 48, lit(s) ? L(s) : 'var(--s-ico,#c9d2d8)', 'position:absolute;left:182px;top:50px')}
        <div class="lk-bigname" style="top:118px">${label}</div>
        <div class="lk-corner" style="${hz ? 'right:24px;bottom:22px' : ''};color:${lit(s) ? L(s) : 'var(--s-mut,#7f8a93)'}">${b.hold ? 'HOLD' : value}</div>`, b, 'border-radius:var(--s-rad,12px)');
    }
    case 'cover': {
      return root('cover', w, h, `<div class="lk-tag" style="background:#7a1717">${label}</div>
        <div class="lk-armed-under"><span style="color:${L('armed')}">ARMED · KEEP HOLDING</span><span class="lk-coverbar"></span></div>
        <div class="lk-coverlid"><span class="lk-covertxt">✱ LIFT COVER</span><span class="lk-coversub">${b.hold ? 'THEN HOLD TO CONFIRM' : 'TAP TO SEND'}</span></div>`, b, 'background:var(--s-bg,#16191c);border-radius:var(--s-rad,14px)');
    }
  }
  return '';
}

function master(b: BlockModel, w: number, h: number, cw: number, ch: number): string {
  const caps = b.caps ?? [];
  const space = b.look === 'space';
  const pad = 14;
  const capW = cw > 1 && caps.length > 1 ? (w - pad * 3) / 2 : w - pad * 2;
  const capH = ch > 1 && caps.length > 1 ? (h - pad * 3) / 2 : h - pad * 2;
  const one = (c: NonNullable<BlockModel['caps']>[number]) => {
    const name = c.level === 'caution' ? 'CAUTION' : 'WARNING';
    const sub = c.lit ? `${c.count > 1 ? `${c.count} · ` : ''}${esc(c.first ?? '')}` : 'ALL CLEAR';
    const style = space
      ? (c.lit
        ? `background:${glow(c.level, 22)};border:2px solid ${L(c.level)};color:${L(c.level)};box-shadow:0 0 22px ${glow(c.level, 45)},inset 0 0 18px ${glow(c.level, 30)}`
        : 'background:var(--s-face,#061420);border:2px solid var(--s-bd,#17344a);color:var(--s-ico,var(--s-ico,#4d6f86))')
      : (c.lit
        ? `background:${L(c.level)};color:#120a00;box-shadow:0 0 22px ${glow(c.level)},inset 0 0 18px #ffffff40;border:3px solid #050607`
        : `background:color-mix(in srgb,${L(c.level)} 10%,#0a0c0e);color:color-mix(in srgb,${L(c.level)} 30%,#0a0c0e);border:3px solid #050607`);
    return `<button type="button" class="lk-cap${c.flash ? ' lk-blink' : ''}" data-ack="${c.level}" aria-label="Master ${name.toLowerCase()}, ${c.lit ? `${c.count} active, tap to acknowledge` : 'all clear'}" style="width:${capW}px;height:${capH}px;${style};${space ? 'border-radius:var(--s-rad,4px);font-family:Montserrat,sans-serif' : 'border-radius:var(--s-rad,10px)'}">
      <span style="font-size:${space ? 22 : 28}px">MASTER</span><span style="font-size:${space ? 22 : 28}px">${name}</span>
      <span class="lk-capsub">${sub}</span></button>`;
  };
  const dir = ch > 1 && cw === 1 ? 'column' : 'row';
  return `<div class="blk lk lk-master${space ? ' lk-space' : ''}" style="width:${w}px;height:${h}px;flex-direction:${dir};gap:${pad}px;padding:${pad}px;box-sizing:border-box;align-items:center;justify-content:center;${space ? NAVY : 'border-radius:var(--s-rad,14px)'}">${space ? '' : SCREWS}${caps.map(one).join('')}</div>`;
}

function panel(b: BlockModel, w: number, h: number): string {
  const cells = (b.cells ?? []).map((c) => {
    const st = lit(c.light)
      ? `background:${L(c.light)};color:#0b0e10;box-shadow:0 0 12px ${glow(c.light)},inset 0 0 10px #ffffff40`
      : `background:color-mix(in srgb,${L('off')} 50%,#0a0c0e);color:${c.act && commandFromAct(c.act) ? 'var(--s-txt,#c3ccd2)' : 'var(--s-dim,#4a545c)'}`; // page keys must be readable while unlit
    return `<button type="button" class="lk-cell" ${c.act ? `data-act="${esc(c.act)}"` : ''} style="${st}"><span class="lk-celltxt">${esc(c.label)}</span></button>`;
  }).join('');
  return `<div class="blk lk lk-panel${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,14px)">${SCREWS}<div class="lk-lbl">${upper(b.label)}</div>
    <div style="position:absolute;left:22px;right:22px;top:48px;bottom:22px;display:grid;grid-template-columns:repeat(${b.cols ?? 3},minmax(0,1fr));gap:10px">${cells}</div></div>`;
}

function selector(b: BlockModel, w: number, h: number): string {
  const [a, c] = b.options ?? [];
  if (!a || !c) return '';
  if (b.look === 'onoff') return onOff(b, w, h, a, c);
  if (b.look === 'split') {
    const half = (o: typeof a, left: boolean) => {
      const col = o.active ? L('on') : 'var(--s-dim,#2b4c63)', txt = o.active ? L('on') : 'var(--s-mut,#7ea0b6)';
      return `<button type="button" class="lk-zone" data-act="${esc(o.act)}" aria-label="${esc(o.label)}" style="position:absolute;${left ? 'left:0' : 'right:0'};top:0;bottom:0;width:50%">
        <svg width="100" height="200" viewBox="${left ? '0' : '100'} 0 100 200" style="position:absolute;inset:0" aria-hidden="true"><path d="${left ? 'M96 42 A64 64 0 0 0 96 170 Z' : 'M104 42 A64 64 0 0 1 104 170 Z'}" fill="${o.active ? glow('on', 15) : 'transparent'}" stroke="${col}" stroke-width="3"/></svg>
        ${icon(o.icon, 34, txt, `position:absolute;${left ? 'left:50px' : 'left:16px'};top:78px`)}
        <span style="position:absolute;${left ? 'left:46px' : 'left:12px'};top:120px;width:44px;text-align:center;font:700 13px/1 var(--s-lf,Montserrat),sans-serif;letter-spacing:.1em;color:${txt}">${esc(o.label)}</span></button>`;
    };
    return `<div class="blk lk lk-split${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;${NAVY}">
      <div class="lk-nm" style="top:18px;font-size:12px">${upper(b.label)}</div>${half(a, true)}${half(c, false)}</div>`;
  }
  const ang = a.active ? -45 : c.active ? 45 : 0;
  const leg = (o: typeof a, left: boolean) => `<button type="button" class="lk-zone" data-act="${esc(o.act)}" aria-label="${esc(o.label)}" style="position:absolute;${left ? 'left:0' : 'right:0'};top:0;bottom:0;width:50%">
    <span class="lk-leg" style="${left ? 'left:32px' : 'right:32px'};top:50px;${o.active ? `color:${L('on')};text-shadow:0 0 8px ${glow('on')}` : 'color:var(--s-txt,#c3ccd2)'}">${esc(o.label)}</span></button>`;
  return `<div class="blk lk lk-rotary${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,14px)">${SCREWS}<div class="lk-lbl">${upper(b.label)}</div>
    <svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">
      <circle cx="100" cy="122" r="50" fill="#0c0e10"/><circle cx="100" cy="122" r="44" fill="#262b30" stroke="#5a6269" stroke-width="5" stroke-dasharray="3 4"/>
      <circle cx="100" cy="122" r="34" fill="#1b1f23"/>
      <g transform="rotate(${ang} 100 122)"><rect x="95" y="76" width="10" height="56" rx="4" fill="#202428"/><rect x="98" y="80" width="4" height="30" rx="2" fill="#f2f5f7"/></g>
      <line x1="62" y1="84" x2="68" y2="90" stroke="var(--s-txt,#c3ccd2)" stroke-width="3"/><line x1="138" y1="84" x2="132" y2="90" stroke="var(--s-txt,#c3ccd2)" stroke-width="3"/></svg>
    ${leg(a, true)}${leg(c, false)}</div>`;
}

function alerts(b: BlockModel, w: number, h: number, ch: number): string {
  const rows = (b.cells ?? []).map((c) => `<div class="lk-alert"><span class="lk-dot" style="background:${L(c.light)};box-shadow:0 0 8px ${glow(c.light)}"></span><span style="color:${L(c.light)}">${esc(c.label)}</span></div>`).join('');
  const empty = `<div style="font:600 15px/1.3 'JetBrains Mono',monospace;color:${L('on')};letter-spacing:.1em">ALL CLEAR</div>`;
  return `<div class="blk lk lk-alerts" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,14px)">${SCREWS}
    <div class="lk-lbl" style="text-align:left;left:22px">ALERTS <span style="float:right;margin-right:22px;color:var(--s-mut,#8b959d)">${esc(b.tag ?? '')}</span></div>
    <div style="position:absolute;left:22px;right:22px;top:50px;bottom:18px;display:grid;grid-template-columns:repeat(${ch > 1 ? 1 : 2},minmax(0,1fr));align-content:start;gap:8px 14px">${rows || empty}</div></div>`;
}

/** A page button: a key with a lamp bar that lights on the page on screen. Sizes follow the block view. */
function pageKey(b: BlockModel, w: number, h: number): string {
  if (b.look === 'small' || b.look === 'strip') {
    const key = small({ ...b, value: undefined }, w, h);
    return `<div class="blk lk lk-pagekey${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,10px)">
      <button type="button" class="lk-zone lk-pkzone"${b.act ? ` data-act="${esc(b.act)}"` : ''} aria-label="${esc(b.label)} page${lit(b.light) ? ', on screen now' : ''}"${lit(b.light) ? ' aria-current="page"' : ''}>${key}</button></div>`;
  }
  const on = lit(b.light);
  const col = on ? L('on') : 'var(--s-ico,#c9d2d8)';
  const bar = on ? `background:${L('on')};box-shadow:0 0 10px ${glow('on')}` : 'background:var(--s-dim,#3a424a)';
  const wide = w > h, big = w > 200 && h > 200, tall = h > w;
  const ic = big ? 120 : tall ? 80 : wide ? 76 : 52;
  const name = `<div class="lk-pkname" style="font-size:${big ? 40 : tall ? 28 : wide ? 34 : 22}px;color:${on ? L('on') : 'var(--s-lbl,#eef2f4)'}">${upper(b.label)}</div>`;
  const sub = b.idle ? '<div class="lk-pksub">TAP THE BLOCK IN THE DESIGNER</div>'
    : (wide || tall || big) && b.sub ? `<div class="lk-pksub">${esc(b.sub)}</div>` : '';
  const tag = big && b.tag ? `<div class="lk-pksub">${esc(b.tag)}</div>` : '';
  const body = wide && !big
    ? `<div class="lk-pkrow">${icon(b.icon, ic, col)}<div style="min-width:0">${name}${sub}</div></div>`
    : `<div class="lk-pkcol">${icon(b.icon, ic, col)}${name}${sub}${tag}</div>`;
  const aria = `${esc(b.label)} page${on ? ', on screen now' : ''}`;
  return `<div class="blk lk lk-pagekey${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px">
    <button type="button" class="lk-zone lk-pkzone"${b.act ? ` data-act="${esc(b.act)}"` : ''} aria-label="${aria}"${on ? ' aria-current="page"' : ''}>
    <span class="lk-pkbar" style="${bar}"></span>${body}</button></div>`;
}

/** Two halves in one square: ON sends the ON action, OFF the OFF action. The lit half shows what the ship reports. */
function onOff(b: BlockModel, w: number, h: number, on: NonNullable<BlockModel['options']>[0], off: NonNullable<BlockModel['options']>[0]): string {
  const onCol: LightState = lit(b.light) ? b.light : 'on';
  const half = (o: typeof on, col: LightState) => {
    const bar = o.active ? `background:${L(col)};box-shadow:0 0 8px ${glow(col)}` : 'background:var(--s-dim,#363d44)';
    return `<button type="button" class="lk-zone lk-half2" data-act="${esc(o.act)}" aria-label="${esc(b.label)} ${o.label}${o.active ? ', now' : ''}"${o.active ? ' aria-pressed="true"' : ''}>
      <span class="lk-h2bar" style="${bar}"></span><span class="lk-h2txt" style="font-size:${h < 200 ? (o.label.length > 5 ? 13 : 15) : o.label.length > 5 ? 14 : o.label.length > 3 ? 17 : 20}px;color:${o.active ? 'var(--s-txt,#eef2f4)' : 'var(--s-mut,#9aa5ad)'}">${o.label}</span></button>`;
  };
  if (h < 200) return `<div class="blk lk lk-onoff lk-ofstrip${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,10px)">
    <div class="lk-oftitle">${icon(b.icon, 14, 'var(--s-lbl,#8fd8ef)')}${upper(b.label)}</div>
    <div class="lk-ofrow">${half(on, b.light === 'moving' ? 'moving' : onCol)}${half(off, b.light === 'moving' ? 'moving' : 'caution')}</div></div>`;
  return `<div class="blk lk lk-onoff${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,12px)">
    <div class="lk-oftitle">${icon(b.icon, 20, 'var(--s-lbl,#8fd8ef)')}${upper(b.label)}</div>
    <div class="lk-ofrow">${half(on, b.light === 'moving' ? 'moving' : onCol)}${half(off, b.light === 'moving' ? 'moving' : 'caution')}</div></div>`;
}

/** Four bat switches with lamps. A red or amber ring marks a system the ship's own warning lamps flag. */
function bank(b: BlockModel, w: number, h: number, uid: string): string {
  const id = esc(uid);
  const sw = (c: NonNullable<BlockModel['cells']>[0]) => {
    const tip = c.on ? 36 : 104;
    const lampCol: LightState = c.warn ?? (c.on ? 'on' : 'off');
    return `<button type="button" class="lk-zone lk-sw" data-act="${esc(c.act ?? '')}" aria-label="${esc(c.label)} ${c.on ? 'on' : 'off'}${c.warn ? ', flagged' : ''}">
      ${led(lampCol === 'off' ? undefined : lampCol, 'left:36px;top:4px', c.warn && c.flash ? 'lk-blink' : '')}
      <span class="lk-swwell" style="${c.warn ? `box-shadow:0 0 0 2px ${L(c.warn)}` : ''}"></span>
      <svg width="84" height="170" viewBox="0 0 84 170" class="lk-abs" aria-hidden="true">${CHROME(`${id}${esc(c.label)}`)}
        <circle cx="42" cy="74" r="13" fill="#2c3237" stroke="#4d555c" stroke-width="2"/>
        <path d="M37 74 L39 ${tip} L45 ${tip} L47 74 Z" fill="url(#chr${id}${esc(c.label)})"/><circle cx="42" cy="${tip}" r="7" fill="#e6ebee"/></svg>
      <span class="lk-swname">${esc(c.label)}</span><span class="lk-swstate" style="color:${c.on ? L('on') : 'var(--s-mut,#6f7a83)'}">${c.on ? 'ON' : 'OFF'}</span></button>`;
  };
  return `<div class="blk lk lk-bank${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,12px)"><div class="lk-bankrow">${(b.cells ?? []).map(sw).join('')}</div></div>`;
}

/** Heading tape across the top, speed and radar altitude tapes below (stack, 2×2) or beside it (row, 3×1). */
function instruments(b: BlockModel, w: number, h: number): string {
  const i = b.instr;
  const row = b.look === 'row';
  const head = (tw: number) => {
    if (!i) return '';
    const px = 3.2, cx = tw / 2, hd = i.heading;
    let out = '';
    for (let d = Math.ceil((hd - 70) / 5) * 5; d <= hd + 70; d += 5) {
      const x = cx + (d - hd) * px;
      if (x < 10 || x > tw - 10) continue;
      const dd = ((d % 360) + 360) % 360, big = dd % 15 === 0;
      out += `<line x1="${x.toFixed(1)}" y1="${big ? 56 : 62}" x2="${x.toFixed(1)}" y2="70" stroke="#5d7584" stroke-width="2"/>`;
      if (big && Math.abs(x - cx) > 58) {
        const lab = ({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' } as Record<number, string>)[dd] ?? String(dd);
        out += `<text x="${x.toFixed(1)}" y="44" text-anchor="middle" class="lk-tk" style="fill:${lab.length === 1 ? 'var(--s-acc,#4fd0f0)' : '#cfe7f2'}">${lab}</text>`;
      }
    }
    return `<svg width="${tw}" height="76" viewBox="0 0 ${tw} 76" aria-hidden="true">${out}
      <rect x="${cx - 40}" y="4" width="80" height="34" rx="4" fill="#06141c" stroke="var(--s-acc,#4fd0f0)" stroke-width="2"/>
      <text x="${cx}" y="29" text-anchor="middle" style="font:600 20px 'JetBrains Mono',monospace;fill:var(--s-val,#7fe3ff)">${Math.round(hd) % 360}°</text>
      <path d="M${cx - 7} 38 L${cx} 47 L${cx + 7} 38 Z" fill="var(--s-acc,#4fd0f0)"/></svg>`;
  };
  const tape = (tw: number, th: number, value: number | null, unit: string, step: number, every: number) => {
    if (value == null) return `<div class="lk-inst lk-noread" style="width:${tw}px;height:${th}px">NO<br>READING</div>`;
    const cy = th / 2, ppu = 4.4 / (step / 5);
    let out = '';
    for (let v = Math.floor((value - cy / ppu) / step) * step; v <= value + cy / ppu; v += step) {
      const y = cy - (v - value) * ppu;
      if (y < 6 || y > th - 6 || v < 0) continue;
      const big = v % every === 0;
      out += `<line x1="${tw - (big ? 26 : 14)}" y1="${y.toFixed(1)}" x2="${tw - 4}" y2="${y.toFixed(1)}" stroke="#5d7584" stroke-width="2"/>`;
      if (big && Math.abs(y - cy) > 42) out += `<text x="${tw - 34}" y="${(y + 5).toFixed(1)}" text-anchor="end" class="lk-tk">${v}</text>`;
    }
    const bw = tw - 26;
    return `<div class="lk-inst" style="width:${tw}px;height:${th}px"><svg width="${tw}" height="${th}" viewBox="0 0 ${tw} ${th}" class="lk-abs" aria-hidden="true">${out}</svg>
      <div class="lk-readout" style="top:${cy - 30}px;width:${bw}px"><b>${Math.round(value)}</b><small>${unit}</small></div>
      <svg width="14" height="20" viewBox="0 0 14 20" style="position:absolute;left:${bw - 2}px;top:${cy - 10}px" aria-hidden="true"><path d="M0 0 L12 10 L0 20 Z" fill="var(--s-acc,#4fd0f0)"/></svg></div>`;
  };
  const ralt = i ? i.ralt : null;
  const inner = !i ? '<div class="lk-noread" style="flex:1">NO SHIP</div>'
    : row
      ? `<div class="lk-instrow">${tape(120, 150, i.speed, 'M/S', 5, 25)}<div class="lk-inst" style="flex:1;height:76px;overflow:hidden">${head(w - 2 * 14 - 2 * 10 - 2 * 120 - 20)}</div>${tape(120, 150, ralt, 'M', 10, 50)}</div>`
      : `<div class="lk-instcap">◂ HEADING ▸</div><div class="lk-inst" style="height:76px;overflow:hidden">${head(w - 2 * 14 - 24 - 2)}</div>
        <div class="lk-instcaps"><span>SPEED</span><span>RADAR ALT</span></div>
        <div class="lk-instpair">${tape((w - 28 - 24 - 12) / 2, h - 28 - 24 - 11 - 76 - 11 - 30, i.speed, 'M/S', 5, 25)}${tape((w - 28 - 24 - 12) / 2, h - 28 - 24 - 11 - 76 - 11 - 30, ralt, 'M', 10, 50)}</div>`;
  return `<div class="blk lk lk-instruments${i ? '' : ' idle'}" style="width:${w}px;height:${h}px;border-radius:var(--s-rad,12px)">${SCREWS}<div class="lk-instface${row ? ' row' : ''}">${inner}</div></div>`;
}

/** A section frame: a screwed bezel with its title between two lamp-coloured rules. Drawn under the blocks. */
export function frameHtml(f: Frame, accent: string, theme: ThemeName = 'cockpit'): string {
  const b = frameBox(f);
  return `<div class="lk-frame" style="left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;--fa:${esc(accent)};${skinVars(theme, 'aircraft')}">${SCREWS}<div class="lk-ftitle">${upper(f.title)}</div></div>`;
}
