import { commandFromAct } from '../shared/control';
import type { BlockModel } from '../shared/blocks';
import type { LightState } from '../shared/lights';
import { CELL, GAP } from '../shared/layout';

/**
 * Drawings for the aircraft-style and space-themed buttons, the master caution caps, the annunciator
 * panel and the mode selector. Lamp colours come from CSS custom properties (--l-on, --l-caution, ...)
 * set on the block root, so the global palette and per-block colours apply without redrawing logic.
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

const SCREWS = '<span class="lk-screw" style="left:8px;top:8px"></span><span class="lk-screw" style="right:8px;top:8px"></span><span class="lk-screw" style="left:8px;bottom:8px"></span><span class="lk-screw" style="right:8px;bottom:8px"></span>';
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

/** Root wrapper for a fixed-design block. */
function root(look: string, w: number, h: number, inner: string, b: BlockModel, extra = ''): string {
  const act = b.act ? ` data-act="${esc(b.act)}"${b.hold ? ' data-hold=""' : ''}` : '';
  return `<div class="blk lk lk-${esc(look)}${b.idle ? ' idle' : ''}"${act} style="width:${w}px;height:${h}px;${extra}">${inner}</div>`;
}

export function renderLook(b: BlockModel, cw: number, ch: number, uid: string): string {
  const w = cw * CELL + (cw - 1) * GAP;
  const h = ch * CELL + (ch - 1) * GAP;
  switch (b.kind) {
    case 'button': return button(b, w, h, uid);
    case 'master': return master(b, w, h, cw, ch);
    case 'panel': return panel(b, w, h);
    case 'selector': return selector(b, w, h);
    case 'alerts': return alerts(b, w, h, ch);
    case 'pagekey': return pageKey(b, w, h);
    default: return '';
  }
}

function button(b: BlockModel, w: number, h: number, uid: string): string {
  const id = esc(uid);
  const s = b.light;
  const label = upper(b.label);
  const value = upper(b.value);
  switch (b.look) {
    case 'toggle': {
      const up = b.state === 'on';
      return root('toggle', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>${led(s, 'left:34px;top:70px')}
        <div class="lk-leg" style="left:54px;top:68px">ON</div><div class="lk-leg" style="left:54px;top:150px">OFF</div>
        <svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">${CHROME(id)}${nut(132, 112)}${bat(id, 132, 112, up)}</svg>`, b, 'border-radius:14px');
    }
    case 'korry': {
      const word = lit(s) ? `color:${L(s)};text-shadow:0 0 10px ${glow(s)},0 0 2px ${L(s)}` : 'color:#39424a';
      return root('korry', w, h, `${SCREWS}<div class="lk-glass" style="left:24px;top:26px;width:152px;height:148px;border-radius:8px;flex-direction:column;background:color-mix(in srgb,${L('off')} 40%,#0a0c0e)">
        <div class="lk-half" style="font-size:${label.length > 9 ? 18 : 24}px;color:${lit(s) ? '#e6ecef' : '#7d878f'};border-bottom:2px solid #1c2125">${label}</div>
        <div class="lk-half" style="font-size:${value.length > 6 ? 22 : 30}px;${word}">${value}</div></div>`, b, 'border-radius:14px');
    }
    case 'guarded': {
      const hz = `<defs><pattern id="hz${id}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="#c42121"/><rect width="8" height="16" fill="#e8c21c"/></pattern></defs>`;
      return root('guarded', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>
        <span class="lk-led lk-armlamp" style="left:34px;top:74px"></span>
        <div class="lk-leg lk-safe" style="left:30px;top:96px;font-size:15px;color:#8b959d">SAFE</div>
        <div class="lk-leg lk-armed" style="left:30px;top:96px;font-size:15px;color:${L('armed')}">ARMED</div>
        <svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">${CHROME(id)}${hz}${nut(132, 118)}
          <g class="lk-handle-down">${bat(id, 132, 118, false, 36)}</g><g class="lk-handle-up">${bat(id, 132, 118, true)}</g>
          <g class="lk-cover-closed"><rect x="96" y="58" width="72" height="104" rx="8" fill="url(#hz${id})" stroke="#2a0a0a" stroke-width="3" opacity=".93"/><rect x="96" y="58" width="72" height="12" rx="4" fill="#7a1717"/></g>
          <g class="lk-cover-open"><rect x="96" y="40" width="72" height="20" rx="5" fill="url(#hz${id})" stroke="#2a0a0a" stroke-width="3"/></g></svg>`, b, 'border-radius:14px');
    }
    case 'rocker': {
      const on = b.state === 'on';
      const raised = 'background:linear-gradient(180deg,#30363c,#1d2125)', pressed = 'background:linear-gradient(180deg,#121518,#1c2024)';
      return root('rocker', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>
        <span style="position:absolute;left:60px;top:46px;width:80px;height:8px;border-radius:4px;background:${lit(s) ? L(s) : L('off')};${lit(s) ? `box-shadow:0 0 12px ${glow(s)}` : ''}"></span>
        <div style="position:absolute;left:52px;top:64px;width:96px;height:116px;border-radius:10px;border:3px solid #050607;overflow:hidden;display:flex;flex-direction:column">
        <div class="lk-half" style="font-size:18px;color:#e3e9ed;${on ? pressed : raised};border-bottom:2px solid #050607">ON</div>
        <div class="lk-half" style="font-size:18px;color:#e3e9ed;${on ? raised : pressed}">OFF</div></div>`, b, 'border-radius:14px');
    }
    case 'lever': {
      const knobY = s === 'moving' ? 262 : b.state === 'on' ? 340 : 178;
      const lamp = (x: number, y: number, t: string) => `<div class="lk-lamp" style="left:${x}px;top:${y}px;${lit(s) ? `background:${L(s)};box-shadow:0 0 14px ${glow(s)};color:#0b0e10` : `background:${L('off')};color:#59636b`}">${t}</div>`;
      return root('lever', w, h, `${SCREWS}<div class="lk-lbl">${label}</div>${lamp(80, 46, 'N')}${lamp(34, 88, 'L')}${lamp(126, 88, 'R')}
        <div class="lk-leg" style="left:28px;top:170px">UP</div><div class="lk-leg" style="left:28px;top:332px">DN</div>
        <svg width="200" height="412" viewBox="0 0 200 412" class="lk-abs" aria-hidden="true">${CHROME(id)}
          <rect x="88" y="160" width="24" height="200" rx="12" fill="#07090a" stroke="#3a4248" stroke-width="2"/>
          <rect x="94" y="${Math.min(knobY, 262)}" width="12" height="${Math.abs(knobY - 262)}" fill="url(#chr${id})"/>
          <circle cx="100" cy="${knobY}" r="30" fill="#e9edf0" stroke="#9aa3aa" stroke-width="3"/>
          <circle cx="100" cy="${knobY}" r="30" fill="none" stroke="#5d666d" stroke-width="7" stroke-dasharray="4 5" opacity=".55"/>
          <circle cx="100" cy="${knobY}" r="13" fill="#c9d0d5"/></svg>
        <div class="lk-leg" style="left:0;right:0;top:374px;text-align:center;font-size:15px;color:${lit(s) ? L(s) : '#8b959d'}">${value}</div>`, b, 'border-radius:14px');
    }
    case 'hex': {
      const c = lit(s) ? L(s) : '#2b4c63';
      return root('hex', w, h, `<svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" style="${lit(s) ? `filter:drop-shadow(0 0 8px ${glow(s)})` : ''}" aria-hidden="true">
        <polygon points="100,16 156,48 156,112 100,144 44,112 44,48" fill="${lit(s) ? glow(s, 15) : 'none'}" stroke="${c}" stroke-width="3"/>
        <polygon points="100,28 146,54 146,106 100,132 54,106 54,54" fill="none" stroke="${c}" stroke-width="1" opacity=".5"/></svg>
        ${icon(b.icon, 52, lit(s) ? L(s) : '#4d6f86', 'position:absolute;left:74px;top:54px')}
        <div class="lk-nm" style="top:156px">${label}</div><div class="lk-vl" style="top:176px;color:${lit(s) ? L(s) : '#7ea0b6'}">${value}</div>`, b, 'background:#061420;border:1px solid #17344a;border-radius:6px');
    }
    case 'bracket': {
      const c = lit(s) ? L(s) : '#2b4c63';
      const corner = (pos: string, sides: string) => `<span style="position:absolute;${pos};width:34px;height:34px;${sides.split(' ').map((sd) => `border-${sd}:3px solid ${c}`).join(';')}"></span>`;
      return root('bracket', w, h, `${corner('left:16px;top:16px', 'left top')}${corner('right:16px;top:16px', 'right top')}${corner('left:16px;bottom:16px', 'left bottom')}${corner('right:16px;bottom:16px', 'right bottom')}
        ${icon(b.icon, 60, lit(s) ? L(s) : '#4d6f86', `position:absolute;left:70px;top:46px;${lit(s) ? `filter:drop-shadow(0 0 8px ${glow(s)})` : ''}`)}
        <div class="lk-nm" style="top:122px">${label}</div><div class="lk-vl" style="top:144px;color:${lit(s) ? L(s) : '#7ea0b6'}">${value}</div>`, b,
        `background:#061420${lit(s) ? ` repeating-linear-gradient(0deg,${glow(s, 15)} 0 2px,transparent 2px 6px)` : ''};border:1px solid #17344a;border-radius:6px`);
    }
    case 'orbit': {
      const c = lit(s) ? L(s) : '#2b4c63';
      const spin = s === 'moving';
      return root('orbit', w, h, `<svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" style="${lit(s) ? `filter:drop-shadow(0 0 6px ${glow(s)})` : ''}" aria-hidden="true">
        <circle cx="100" cy="96" r="66" fill="none" stroke="#12293a" stroke-width="10"/>
        <g class="${spin ? 'lk-spin' : ''}"><circle cx="100" cy="96" r="66" fill="none" stroke="${c}" stroke-width="6" stroke-dasharray="${spin ? '60 30' : '125 12'}" stroke-linecap="round"/></g>
        <circle cx="100" cy="96" r="52" fill="none" stroke="${c}" stroke-width="1" opacity=".5"/><circle cx="100" cy="30" r="5" fill="${c}"/></svg>
        ${icon(b.icon, 52, lit(s) ? L(s) : '#4d6f86', 'position:absolute;left:74px;top:56px')}
        <div class="lk-nm" style="top:114px;font-size:12px">${label}</div><div class="lk-vl" style="top:174px;color:${lit(s) ? L(s) : '#7ea0b6'}">${value}</div>`, b, 'background:#061420;border:1px solid #17344a;border-radius:6px');
    }
    case 'plate': {
      const clip = 'clip-path:polygon(22px 0,100% 0,100% calc(100% - 22px),calc(100% - 22px) 100%,0 100%,0 22px)';
      return root('plate', w, h, `<div style="position:absolute;inset:0;background:#17344a;${clip}"></div><div style="position:absolute;inset:1px;background:linear-gradient(160deg,#0c2333,#061420);${clip}"></div>
        ${icon(b.icon, 40, lit(s) ? L(s) : '#4d6f86', 'position:absolute;left:22px;top:24px')}
        <div style="position:absolute;left:22px;right:22px;top:96px;font:700 17px/1 Montserrat,sans-serif;letter-spacing:.12em;color:#eaf6ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${label}</div>
        <div style="position:absolute;left:22px;top:122px;font:600 24px/1 'Bai Jamjuree',sans-serif;color:${lit(s) ? L(s) : '#7ea0b6'}">${value}</div>
        <span style="position:absolute;left:22px;right:30px;bottom:20px;height:6px;border-radius:3px;background:${lit(s) ? L(s) : '#16303f'};${lit(s) ? `box-shadow:0 0 14px ${glow(s)}` : ''}"></span>`, b);
    }
    case 'capsule': {
      const fill = b.state === 'on' && s !== 'moving' ? 112 : s === 'moving' ? 56 : 0;
      const c = lit(s) ? L(s) : '#2b4c63';
      return root('capsule', w, h, `<div style="position:absolute;left:30px;top:24px;width:44px;height:130px;border-radius:22px;border:2px solid ${c};background:#030c13;overflow:hidden;box-sizing:border-box;${lit(s) ? `box-shadow:0 0 18px ${glow(s)}` : ''}">
        <div style="position:absolute;left:6px;right:6px;bottom:7px;height:${fill}px;border-radius:16px;background:${c}"></div></div>
        ${icon(b.icon, 56, lit(s) ? L(s) : '#4d6f86', 'position:absolute;left:100px;top:34px')}
        <div style="position:absolute;left:92px;right:8px;top:104px;font:700 15px/1 Montserrat,sans-serif;letter-spacing:.1em;color:#eaf6ff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${label}</div>
        <div style="position:absolute;left:92px;top:128px;font:600 13px/1 'JetBrains Mono',monospace;letter-spacing:.1em;color:${lit(s) ? L(s) : '#7ea0b6'}">${value}</div>`, b, 'background:#061420;border:1px solid #17344a;border-radius:6px');
    }
    case 'holdring': {
      const circ = (2 * Math.PI * 64).toFixed(1);
      return root('holdring', w, h, `<svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">
        <circle cx="100" cy="94" r="64" fill="none" stroke="#12293a" stroke-width="10"/>
        <circle class="lk-ring" cx="100" cy="94" r="64" fill="none" stroke="${L('armed')}" stroke-width="10" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" transform="rotate(-90 100 94)" stroke-linecap="round" style="--circ:${circ}"/>
        <circle cx="100" cy="94" r="48" fill="#0a1c29" stroke="#1f3d52" stroke-width="2"/></svg>
        <div class="lk-nm" style="top:${label.length > 9 ? 76 : 86}px;font-size:13px;letter-spacing:.06em;padding:0 56px;white-space:normal;line-height:1.2">${label}</div>
        <div class="lk-vl" style="top:176px;color:#7ea0b6">${b.hold ? 'HOLD' : value}</div>`, b, 'background:#061420;border:1px solid #17344a;border-radius:6px');
    }
    case 'slide': {
      const chev = [0, 1, 2, 3].map((i) => `<path d="M${150 + i * 34} 104 l14 14 l-14 14" fill="none" stroke="var(--slide-c)" stroke-width="4" opacity="${(0.35 + i * 0.2).toFixed(2)}"/>`).join('');
      return root('slide', w, h, `<div class="lk-nm" style="top:26px;text-align:left;left:24px">${label}</div>
        <div class="lk-vl" style="top:28px;left:auto;right:24px;text-align:right;color:var(--slide-c)">SLIDE TO ${label}</div>
        <svg width="412" height="200" viewBox="0 0 412 200" class="lk-abs" aria-hidden="true">
          <rect x="20" y="78" width="372" height="80" rx="40" fill="#030c13" stroke="var(--slide-c)" stroke-width="2"/>
          <rect class="lk-slide-fill" x="20" y="78" height="80" rx="40" fill="${glow('armed', 33)}"/>${chev}
          <g class="lk-thumb"><circle cx="60" cy="118" r="32" fill="#0c2333" stroke="var(--slide-c)" stroke-width="3"/><path d="M52 106 l12 12 l-12 12" fill="none" stroke="#eaf6ff" stroke-width="4"/></g></svg>`, b, 'background:#061420;border:1px solid #17344a;border-radius:6px');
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
        : 'background:#061420;border:2px solid #17344a;color:#4d6f86')
      : (c.lit
        ? `background:${L(c.level)};color:#120a00;box-shadow:0 0 22px ${glow(c.level)},inset 0 0 18px #ffffff40;border:3px solid #050607`
        : `background:color-mix(in srgb,${L(c.level)} 10%,#0a0c0e);color:color-mix(in srgb,${L(c.level)} 30%,#0a0c0e);border:3px solid #050607`);
    return `<button type="button" class="lk-cap${c.flash ? ' lk-blink' : ''}" data-ack="${c.level}" aria-label="Master ${name.toLowerCase()}, ${c.lit ? `${c.count} active, tap to acknowledge` : 'all clear'}" style="width:${capW}px;height:${capH}px;${style};${space ? 'border-radius:4px;font-family:Montserrat,sans-serif' : 'border-radius:10px'}">
      <span style="font-size:${space ? 22 : 28}px">MASTER</span><span style="font-size:${space ? 22 : 28}px">${name}</span>
      <span class="lk-capsub">${sub}</span></button>`;
  };
  const dir = ch > 1 && cw === 1 ? 'column' : 'row';
  return `<div class="blk lk lk-master${space ? ' lk-space' : ''}" style="width:${w}px;height:${h}px;flex-direction:${dir};gap:${pad}px;padding:${pad}px;box-sizing:border-box;align-items:center;justify-content:center;${space ? 'background:#061420;border:1px solid #17344a;border-radius:6px' : 'border-radius:14px'}">${space ? '' : SCREWS}${caps.map(one).join('')}</div>`;
}

function panel(b: BlockModel, w: number, h: number): string {
  const cells = (b.cells ?? []).map((c) => {
    const st = lit(c.light)
      ? `background:${L(c.light)};color:#0b0e10;box-shadow:0 0 12px ${glow(c.light)},inset 0 0 10px #ffffff40`
      : `background:color-mix(in srgb,${L('off')} 50%,#0a0c0e);color:${c.act && commandFromAct(c.act) ? '#c3ccd2' : '#4a545c'}`; // page keys must be readable while unlit
    return `<button type="button" class="lk-cell" ${c.act ? `data-act="${esc(c.act)}"` : ''} style="${st}"><span class="lk-celltxt">${esc(c.label)}</span></button>`;
  }).join('');
  return `<div class="blk lk lk-panel${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:14px">${SCREWS}<div class="lk-lbl">${upper(b.label)}</div>
    <div style="position:absolute;left:22px;right:22px;top:48px;bottom:22px;display:grid;grid-template-columns:repeat(${b.cols ?? 3},minmax(0,1fr));gap:10px">${cells}</div></div>`;
}

function selector(b: BlockModel, w: number, h: number): string {
  const [a, c] = b.options ?? [];
  if (!a || !c) return '';
  if (b.look === 'split') {
    const half = (o: typeof a, left: boolean) => {
      const col = o.active ? L('on') : '#2b4c63', txt = o.active ? L('on') : '#7ea0b6';
      return `<button type="button" class="lk-zone" data-act="${esc(o.act)}" aria-label="${esc(o.label)}" style="position:absolute;${left ? 'left:0' : 'right:0'};top:0;bottom:0;width:50%">
        <svg width="100" height="200" viewBox="${left ? '0' : '100'} 0 100 200" style="position:absolute;inset:0" aria-hidden="true"><path d="${left ? 'M96 42 A64 64 0 0 0 96 170 Z' : 'M104 42 A64 64 0 0 1 104 170 Z'}" fill="${o.active ? glow('on', 15) : 'transparent'}" stroke="${col}" stroke-width="3"/></svg>
        ${icon(o.icon, 34, txt, `position:absolute;${left ? 'left:50px' : 'left:16px'};top:78px`)}
        <span style="position:absolute;${left ? 'left:46px' : 'left:12px'};top:120px;width:44px;text-align:center;font:700 13px/1 Montserrat,sans-serif;letter-spacing:.1em;color:${txt}">${esc(o.label)}</span></button>`;
    };
    return `<div class="blk lk lk-split${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;background:#061420;border:1px solid #17344a;border-radius:6px">
      <div class="lk-nm" style="top:18px;font-size:12px">${upper(b.label)}</div>${half(a, true)}${half(c, false)}</div>`;
  }
  const ang = a.active ? -45 : c.active ? 45 : 0;
  const leg = (o: typeof a, left: boolean) => `<button type="button" class="lk-zone" data-act="${esc(o.act)}" aria-label="${esc(o.label)}" style="position:absolute;${left ? 'left:0' : 'right:0'};top:0;bottom:0;width:50%">
    <span class="lk-leg" style="${left ? 'left:32px' : 'right:32px'};top:50px;${o.active ? `color:${L('on')};text-shadow:0 0 8px ${glow('on')}` : 'color:#c3ccd2'}">${esc(o.label)}</span></button>`;
  return `<div class="blk lk lk-rotary${b.idle ? ' idle' : ''}" style="width:${w}px;height:${h}px;border-radius:14px">${SCREWS}<div class="lk-lbl">${upper(b.label)}</div>
    <svg width="200" height="200" viewBox="0 0 200 200" class="lk-abs" aria-hidden="true">
      <circle cx="100" cy="122" r="50" fill="#0c0e10"/><circle cx="100" cy="122" r="44" fill="#262b30" stroke="#5a6269" stroke-width="5" stroke-dasharray="3 4"/>
      <circle cx="100" cy="122" r="34" fill="#1b1f23"/>
      <g transform="rotate(${ang} 100 122)"><rect x="95" y="76" width="10" height="56" rx="4" fill="#202428"/><rect x="98" y="80" width="4" height="30" rx="2" fill="#f2f5f7"/></g>
      <line x1="62" y1="84" x2="68" y2="90" stroke="#c3ccd2" stroke-width="3"/><line x1="138" y1="84" x2="132" y2="90" stroke="#c3ccd2" stroke-width="3"/></svg>
    ${leg(a, true)}${leg(c, false)}</div>`;
}

function alerts(b: BlockModel, w: number, h: number, ch: number): string {
  const rows = (b.cells ?? []).map((c) => `<div class="lk-alert"><span class="lk-dot" style="background:${L(c.light)};box-shadow:0 0 8px ${glow(c.light)}"></span><span style="color:${L(c.light)}">${esc(c.label)}</span></div>`).join('');
  const empty = `<div style="font:600 15px/1.3 'JetBrains Mono',monospace;color:${L('on')};letter-spacing:.1em">ALL CLEAR</div>`;
  return `<div class="blk lk lk-alerts" style="width:${w}px;height:${h}px;border-radius:14px">${SCREWS}
    <div class="lk-lbl" style="text-align:left;left:22px">ALERTS <span style="float:right;margin-right:22px;color:#8b959d">${esc(b.tag ?? '')}</span></div>
    <div style="position:absolute;left:22px;right:22px;top:50px;bottom:18px;display:grid;grid-template-columns:repeat(${ch > 1 ? 1 : 2},minmax(0,1fr));align-content:start;gap:8px 14px">${rows || empty}</div></div>`;
}

/** A page button: a key with a lamp bar that lights on the page on screen. Sizes follow the block view. */
function pageKey(b: BlockModel, w: number, h: number): string {
  const on = lit(b.light);
  const col = on ? L('on') : '#c9d2d8';
  const bar = on ? `background:${L('on')};box-shadow:0 0 10px ${glow('on')}` : 'background:#3a424a';
  const wide = w > h, big = w > CELL && h > CELL, tall = h > w;
  const ic = big ? 120 : tall ? 80 : wide ? 76 : 52;
  const name = `<div class="lk-pkname" style="font-size:${big ? 40 : tall ? 28 : wide ? 34 : 22}px;color:${on ? L('on') : '#eef2f4'}">${upper(b.label)}</div>`;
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
