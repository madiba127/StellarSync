import { FULL, SPACE_LOOKS, type BlockModel, type Tone } from '../shared/blocks';
import { CELL, GAP, type ThemeName } from '../shared/layout';
import { DEFAULT_LIGHTS, paletteVars, type Palette } from '../shared/lights';
import { renderLog } from './logpanel';
import { renderSync } from './syncpanel';
import { SCREWS, renderLook } from './looks';
import { skinVars } from './skin';

export interface Theme {
  tile: string; bw: string; border: string; radius: string; clip: string; text: string; muted: string; accent: string;
  warn: string; ok: string; bad: string; track: string; line: string; labelAlign: string; headPad: string; headBg: string;
  headLine: string; labelFont: string; labelSpacing: string; labelColor: string; bodyAlign: string; valWeight: string;
  valFamily: string; chipRadius: string; onBg: string; onFg: string; segments: number;
  /** room the theme takes from drawings on each side, px */
  inset?: number;
}

export const THEMES: Record<ThemeName, Theme> = {
  terminal: {
    tile: 'linear-gradient(180deg,#2c4050,#1c2a36)', bw: '1px', border: 'rgba(160,200,225,.2)', radius: '0px', clip: 'none', text: '#e6eef4',
    muted: '#9fb4c3', accent: '#5fd0e8', warn: '#f2c94c', ok: '#75d69c', bad: '#f98c86', track: 'rgba(8,16,22,.85)', line: 'rgba(160,200,225,.18)',
    labelAlign: 'flex-start', headPad: '9px 12px', headBg: 'rgba(70,98,120,.4)', headLine: '1px solid rgba(160,200,225,.14)',
    labelFont: '600 14px/1 Montserrat,sans-serif', labelSpacing: '.02em', labelColor: '#ffffff', bodyAlign: 'flex-start', valWeight: '600',
    valFamily: "'Bai Jamjuree',sans-serif", chipRadius: '0px', onBg: 'rgba(95,208,232,.35)', onFg: '#e6eef4', segments: 1,
  },
  tiles: {
    tile: '#070b10', bw: '2px', border: '#3f8fd8', radius: '14px', clip: 'none', text: '#ffffff', muted: '#8aa4bd', accent: '#3f8fd8',
    warn: '#e7a52e', ok: '#2fbf71', bad: '#ef5a5a', track: '#14202c', line: '#22303d', labelAlign: 'center', headPad: '12px 10px 0',
    headBg: 'transparent', headLine: '0 solid transparent', labelFont: '700 16px/1 Montserrat,sans-serif', labelSpacing: '.04em',
    labelColor: '#cfe6ff', bodyAlign: 'center', valWeight: '800', valFamily: 'Montserrat,sans-serif', chipRadius: '8px', onBg: '#0e2a1b', onFg: '#ffffff', segments: 1,
  },
  deepspace: {
    tile: '#0f2c3e', bw: '0px', border: 'transparent', radius: '0px', clip: 'polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)',
    text: '#ffffff', muted: '#a1b7c5', accent: '#54adf7', warn: '#edaa45', ok: '#75d69c', bad: '#f98c86', track: '#163a52',
    line: 'rgba(173,211,235,.14)', labelAlign: 'flex-start', headPad: '14px 14px 0', headBg: 'transparent', headLine: '0 solid transparent',
    labelFont: "600 12px/1 'JetBrains Mono',monospace", labelSpacing: '.16em', labelColor: '#54adf7', bodyAlign: 'flex-start', valWeight: '600',
    valFamily: 'Montserrat,sans-serif', chipRadius: '4px', onBg: '#54adf7', onFg: '#000000', segments: 10,
  },
  // the face of the aircraft-style buttons, with readings on a recessed screen (see .t-cockpit in blocks.css)
  cockpit: {
    tile: 'linear-gradient(180deg,#24292e 0%,#1a1e22 55%,#15181b 100%)', bw: '1px', border: '#353c43', radius: '14px', clip: 'none', text: '#eef2f4', muted: '#8fa3b0',
    accent: '#4fd0f0', warn: '#ff9a1a', ok: '#3ddc84', bad: '#ff5a5a', track: '#1b2730', line: '#1d2f3b', labelAlign: 'center', headPad: '13px 24px 9px',
    headBg: 'transparent', headLine: '0 solid transparent', labelFont: "700 16px/1 'Bai Jamjuree',sans-serif", labelSpacing: '.1em', labelColor: '#f2f5f7',
    bodyAlign: 'center', valWeight: '600', valFamily: "'JetBrains Mono',monospace", chipRadius: '5px', onBg: '#10281c', onFg: '#ffffff', segments: 10, inset: 20,
  },
};

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const icon = (name: string | undefined, size: string) =>
  name ? `<span class="ic i-${esc(name)}" style="width:${size};height:${size}"></span>` : '';

export interface RenderCtx {
  /** URL of the player's or RSI-rendered top-down picture of this ship, if there is one */
  shipImage?: (className: string) => string | undefined;
  uid: string;
  /** ms clock used to keep looping animations in phase across re-renders */
  now?: number;
  /** indicator light colours for this block */
  lights?: Palette;
}

const LOOK_KINDS = new Set(['button', 'master', 'panel', 'selector', 'alerts', 'pagekey', 'instruments', 'bank']);

/** HTML for one block of cols×rows grid cells. */
export function renderBlock(b: BlockModel, themeName: ThemeName, cols: number, rows: number, rc: RenderCtx): string {
  const vars = paletteVars(rc.lights ?? DEFAULT_LIGHTS.palette);
  if (LOOK_KINDS.has(b.kind)) return `<div class="on-${themeName}" style="display:contents;${vars};${esc(skinVars(themeName, SPACE_LOOKS.has(b.look ?? '') ? 'space' : 'aircraft'))}">${renderLook(b, cols, rows, rc.uid)}</div>`;
  const T = THEMES[themeName];
  const w = cols * CELL + (cols - 1) * GAP;
  const h = rows * CELL + (rows - 1) * GAP;
  const cw = cols / FULL, chh = rows / FULL; // size in standard blocks
  const tone = (t: Tone) => (t === 'warn' ? T.warn : t === 'ok' ? T.ok : t === 'bad' ? T.bad : t === 'muted' ? T.muted : null);
  const fill = tone(b.tone) || T.accent;
  const valColor = tone(b.tone) || T.text;
  const groupBorder: Record<string, string> = { ship: T.warn, pilot: T.ok, action: T.ok };
  const border = themeName === 'tiles' ? (tone(b.tone) && b.kind !== 'digits' ? tone(b.tone)! : groupBorder[b.group ?? ''] || T.border) : T.border;
  const labelColor = themeName === 'tiles' && border !== T.border ? border : T.labelColor;
  const p = Math.max(0, Math.min(100, b.pct ?? 0));
  const sz = Math.min(w, h) - (T.inset ?? 0);
  const len = String(b.value ?? '').length;
  const bigSize = chh > 1 ? (cw > 1 ? 110 : 84)
    // monospaced readings are wider, and the recessed screen is narrower
    : T.inset && cw <= 1 ? Math.floor(Math.max(24, Math.min(52, (154 - (b.unit ? (b.unit.length + 1) * 9 : 0)) / (0.61 * Math.max(1, len)))))
    : len > 5 ? 40 : 52;
  const unitSize = chh > 1 ? 26 : 16;
  const midSize = chh > 1 ? 56 : cw > 1 ? 40 : 32;
  const valFont = (px: number) => `font:${T.valWeight} ${px}px/1 ${T.valFamily}`;
  const unit = (px: number) => (b.unit ? `<span style="font:500 ${px}px/1 'Bai Jamjuree';color:${T.muted}"> ${esc(b.unit)}</span>` : '');
  const sub = (px = 13) => (b.sub ? `<div class="sub" style="font:500 ${px}px/1.2 'JetBrains Mono',monospace;color:${T.muted};letter-spacing:.06em;text-transform:uppercase">${esc(b.sub)}</div>` : '');

  let body = '';
  switch (b.kind) {
    case 'digits':
      body = `<div class="val" style="${valFont(bigSize)};color:${valColor};white-space:nowrap">${esc(b.value)}${unit(unitSize)}</div>${sub()}`;
      break;
    case 'bar': {
      const n = T.segments;
      const segs = n === 1
        ? `<div style="flex:${p};background:${fill}"></div><div style="flex:${100 - p}"></div>`
        : Array.from({ length: n }, (_, i) => `<div style="flex:1;background:${i < Math.round(p / 10) ? fill : 'rgba(0,0,0,.25)'}"></div>`).join('');
      body = `<div class="val" style="${valFont(midSize)};color:${valColor}">${esc(b.value)}${unit(16)}</div>
        <div style="width:100%;height:12px;background:${T.track};display:flex;gap:${n === 1 ? 0 : 3}px">${segs}</div>${sub()}`;
      break;
    }
    case 'ring': {
      const rs = Math.min(sz - 70, 220);
      body = `<svg width="${rs}" height="${rs}" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="40" fill="none" stroke="${T.track}" stroke-width="9"/>
        <circle cx="50" cy="50" r="40" fill="none" stroke="${fill}" stroke-width="9" stroke-dasharray="${(p * 2.513).toFixed(1)} 251.3" transform="rotate(-90 50 50)"/>
        <text x="50" y="57" fill="${T.text}" font-family="Montserrat" font-weight="700" font-size="22" text-anchor="middle">${esc(b.value)}</text></svg>${sub(12)}`;
      break;
    }
    case 'arc': {
      const pt = (a: number, r: number) => [60 + r * Math.cos(a), 60 + r * Math.sin(a)].map((x) => x.toFixed(1)).join(' ');
      const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, af = Math.max(a0 + (a1 - a0) * (p / 100), a0 + 0.01);
      const arc = (from: number, to: number) => `M${pt(from, 46)} A46 46 0 ${to - from > Math.PI ? 1 : 0} 1 ${pt(to, 46)}`;
      const aw = Math.min(w - 28 - (T.inset ?? 0) * 1.5, 240);
      body = `<svg width="${aw}" height="${aw * 0.7}" viewBox="0 0 120 84" aria-hidden="true">
        <path d="${arc(a0, a1)}" fill="none" stroke="${T.track}" stroke-width="10"/><path d="${arc(a0, af)}" fill="none" stroke="${fill}" stroke-width="10"/>
        <text x="60" y="66" fill="${T.text}" font-family="Montserrat" font-weight="700" font-size="24" text-anchor="middle">${esc(b.value)}</text></svg>${sub(12)}`;
      break;
    }
    case 'tape':
      body = `<div class="val" style="${valFont(midSize)};color:${T.text}">${esc(b.value)}${unit(16)}</div>
        <div style="position:relative;width:100%;border-top:1px solid ${T.line};padding-top:10px;display:flex;justify-content:space-between;font:500 13px/1 'JetBrains Mono',monospace;color:${T.muted}">
        ${(b.ticks ?? []).map((t) => `<span>${esc(t)}</span>`).join('')}
        <div style="position:absolute;left:calc(50% - 1px);top:-8px;width:3px;height:16px;background:${T.accent}"></div></div>`;
      break;
    case 'compass': {
      const rs = Math.min(sz - 70, 220);
      body = `<svg width="${rs}" height="${rs}" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="none" stroke="${T.line}" stroke-width="2"/>
        <text x="50" y="18" fill="${T.muted}" font-family="JetBrains Mono" font-size="9" text-anchor="middle">N</text>
        <path d="M50 14 L57 50 L50 45 L43 50 Z" fill="${T.accent}" transform="rotate(${(b.deg ?? 0).toFixed(1)} 50 50)"/>
        <text x="50" y="72" fill="${T.text}" font-family="Montserrat" font-weight="700" font-size="14" text-anchor="middle">${esc(b.value)}</text></svg>`;
      break;
    }
    case 'zero': {
      const z = b.zero ?? 0;
      body = `<div class="val" style="${valFont(midSize)};color:${valColor}">${esc(b.value)}${unit(16)}</div>
        <div style="position:relative;width:100%;height:12px;background:${T.track}"><div style="position:absolute;top:0;bottom:0;left:${z >= 0 ? 50 : 50 + z / 2}%;width:${Math.abs(z) / 2}%;background:${fill}"></div><div style="position:absolute;left:50%;top:-4px;bottom:-4px;width:2px;background:${T.text}"></div></div>
        <div style="width:100%;display:flex;justify-content:space-between;font:500 12px/1 'JetBrains Mono',monospace;color:${T.muted}"><span>${esc(b.lo)}</span><span>0</span><span>${esc(b.hi)}</span></div>`;
      break;
    }
    case 'toggle': {
      const isOn = b.state === 'on';
      const ts = Math.min(sz - 90, 120);
      const tgBg = isOn ? T.onBg : T.track;
      const tgColor = isOn ? (themeName === 'deepspace' ? '#000' : T.ok) : T.muted;
      const tgText = isOn ? (themeName === 'deepspace' ? T.accent : T.ok) : T.muted;
      body = `<div style="width:${ts}px;height:${ts}px;border-radius:${T.radius};display:flex;align-items:center;justify-content:center;background:${tgBg};color:${tgColor}">${icon(b.icon || 'ship', '52%')}</div>
        <div class="val" style="font:700 15px/1 Montserrat;letter-spacing:.08em;color:${tgText}">${esc(b.value)}</div>`;
      break;
    }
    case 'chips': {
      const chip = (c: NonNullable<BlockModel['items']>[number]) => {
        // indicator chips take the light palette: on, caution, warning
        const bg = c.state === 'on' ? 'var(--l-on)' : c.state === 'warn' ? 'var(--l-caution)' : c.state === 'bad' ? 'var(--l-warning)' : T.track;
        const fg = c.state === 'off' ? T.muted : '#000';
        const delay = c.flash ? `animation-delay:-${(((rc.now ?? Date.now()) % 900) / 1000).toFixed(2)}s;` : '';
        return `<div class="chip${c.flash ? ' flash' : ''}" style="${delay}display:flex;align-items:center;gap:6px;height:${b.chipH ?? 30}px;padding:0 8px;background:${bg};color:${fg};border-radius:${T.chipRadius};font:700 12px/1 Montserrat;letter-spacing:.06em;overflow:hidden;white-space:nowrap">${icon(c.icon, '14px')}${esc(c.label)}</div>`;
      };
      body = `<div style="width:100%;display:grid;grid-template-columns:repeat(${b.cols ?? 2},minmax(0,1fr));gap:6px">${(b.items ?? []).map(chip).join('')}</div>`;
      break;
    }
    case 'faces': {
      const fc = Math.floor((sz - 70) / 3);
      const f = b.faces ?? [];
      // API order: Front, Back, Left, Right. Two faces are front/back; one is a bubble.
      const cell = (val: number | undefined) =>
        val === undefined ? '<div></div>'
          : `<div style="display:flex;align-items:center;justify-content:center;background:${val < 40 ? (val <= 0 ? T.bad : T.warn) : T.track};color:${val < 40 ? '#000' : T.text}">${val}</div>`;
      const [F, B, L, R] = f.length === 1 ? [f[0], f[0], f[0], f[0]] : [f[0], f[1], f[2], f[3]];
      body = `<div style="display:grid;grid-template-columns:repeat(3,${fc}px);grid-template-rows:repeat(3,${fc}px);gap:4px;font:700 ${chh > 1 ? 30 : 16}px/1 Montserrat">
        <div></div>${cell(F)}<div></div>${cell(L)}<div style="display:flex;align-items:center;justify-content:center;color:${T.muted}">${icon('ship', '70%')}</div>${cell(R)}<div></div>${cell(B)}<div></div></div>`;
      break;
    }
    case 'list':
      body = `<div style="width:100%;display:flex;flex-direction:column;gap:${chh > 1 ? 10 : 5}px">${(b.rows ?? []).map(([l, val, t]) =>
        `<div style="display:flex;justify-content:space-between;gap:10px;font:500 15px/1.15 'Bai Jamjuree';border-bottom:1px solid ${T.line};padding-bottom:4px"><span style="color:${T.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(l)}</span><span style="color:${tone(t) || T.text};font-weight:600;text-align:right;white-space:nowrap">${esc(val)}</span></div>`).join('')}</div>`;
      break;
    case 'text':
      body = `<div class="val" style="width:100%;font:700 ${chh > 1 ? 26 : 19}px/1.2 Montserrat;color:${tone(b.tone) || T.text};overflow:hidden;text-overflow:ellipsis">${esc(b.value)}</div>
        ${(b.lines ?? []).map((l) => `<div style="width:100%;font:500 14px/1.3 'Bai Jamjuree';color:${T.muted};overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(l)}</div>`).join('')}`;
      break;
    case 'spark':
      body = `<div style="width:100%;display:flex;align-items:baseline;justify-content:space-between"><span class="val" style="${valFont(midSize)};color:${valColor}">${esc(b.value)}${unit(15)}</span><span style="font:500 12px/1 'JetBrains Mono';color:${T.muted}">${esc(b.sub)}</span></div>
        <svg width="100%" height="${chh > 1 ? 160 : 60}" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${esc(b.points)}" fill="none" stroke="${fill}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
      break;
    case 'log':
      body = renderLog(b.log!, T, tone, cw);
      break;
    case 'sync':
      body = renderSync(b.sync!, T, tone, cw, chh);
      break;
    case 'holo': {
      const size = Math.min(w - 20, h - (cw === 1 ? 46 : 56)) - (T.inset ?? 0);
      body = holo(b, T, size, rc.uid, b.ship ? rc.shipImage?.(b.ship) : undefined, cw > 1, rc.now ?? Date.now());
      break;
    }
  }

  const tag = b.tag ? `<span style="margin-left:auto;font:600 11px/1 'JetBrains Mono',monospace;letter-spacing:.1em;color:${tone(b.tagTone) || T.muted}">${esc(b.tag)}</span>` : '';
  const center = b.kind === 'holo' || b.kind === 'faces' || b.kind === 'ring' || b.kind === 'compass' || b.kind === 'toggle' || b.kind === 'arc';
  return `<div class="blk t-${themeName}${b.idle ? ' idle' : ''}" style="${vars};width:${w}px;height:${h}px;background:${T.tile};border:${T.bw} solid ${border};border-radius:${T.radius};clip-path:${T.clip};color:${T.text}">
    ${themeName === 'cockpit' ? SCREWS : ''}<div class="head" style="justify-content:${T.labelAlign};padding:${T.headPad};background:${T.headBg};border-bottom:${T.headLine};font:${T.labelFont};letter-spacing:${T.labelSpacing};color:${labelColor}">
      ${icon(b.icon, '18px')}<span class="lbl">${esc(b.label)}</span>${tag}</div>
    <div class="body" style="align-items:${center ? 'center' : T.bodyAlign}">${body}</div></div>`;
}

/** Ship hologram with shield arcs. Faces are in API order Front, Back, Left, Right. */
export function holo(b: BlockModel, T: Theme, size: number, uid: string, image: string | undefined, showNums: boolean, now = Date.now()): string {
  // Negative delays keep the spin and scan loops in phase when the block is redrawn every frame.
  const spinDelay = `style="animation-delay:-${((now % 24000) / 1000).toFixed(2)}s"`;
  const scanT = (now % 6400) / 1000;
  const scanDelay = `style="animation-delay:-${scanT.toFixed(2)}s"`;
  const faces = b.faces ?? [];
  const hull = b.hull;
  const tint = hull === undefined ? T.accent : hull < 30 ? T.bad : hull < 60 ? T.warn : T.accent;
  const toneOf = (v: number) => (v <= 0 ? T.bad : v < 35 ? T.warn : T.accent);
  const rad = (d: number) => (d * Math.PI) / 180;
  const P = (d: number, r: number) => `${(r * Math.cos(rad(d))).toFixed(1)} ${(r * Math.sin(rad(d))).toFixed(1)}`;
  // Screen angle of each face's centre (0 = right, -90 = top/front).
  const centres = faces.length === 4 ? [-90, 90, 180, 0] : faces.length === 2 ? [-90, 90] : [-90];
  const span = faces.length === 4 ? 90 : faces.length === 2 ? 180 : 360;
  const gap = faces.length === 1 ? 0 : 7;
  const arcs = faces.map((v, i) => {
    const mid = centres[i];
    let a0 = mid - span / 2 + gap / 2, a1 = mid + span / 2 - gap / 2;
    if (faces.length === 1) { a0 = -89.9; a1 = 269.9; }
    const color = toneOf(v);
    const [tx, ty] = P(mid, 125).split(' ');
    return `<path d="M${P(a0, 104)} A104 104 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${P(a1, 104)}" fill="none" stroke="${color}" stroke-width="11" ${v <= 0 ? 'stroke-dasharray="4 6"' : ''} opacity="${v <= 0 ? 0.9 : (0.35 + 0.65 * (v / 100)).toFixed(2)}"/>` +
      (showNums ? `<text x="${tx}" y="${ty}" fill="${color}" font-family="Montserrat" font-weight="700" font-size="15" text-anchor="middle" dominant-baseline="middle">${Math.max(0, v)}</text>` : '');
  }).join('');
  const shipPath = 'M0 -92 L10 -60 L14 -20 L60 10 L78 30 L78 40 L20 34 L16 58 L34 74 L34 82 L8 78 L0 86 L-8 78 L-34 82 L-34 74 L-16 58 L-20 34 L-78 40 L-78 30 L-60 10 L-14 -20 L-10 -60 Z';
  const id = esc(uid);
  const art = image
    ? `<mask id="mk${id}"><image href="${esc(image)}" x="-64" y="-64" width="128" height="128" preserveAspectRatio="xMidYMid meet"/></mask>
       <g filter="url(#gl${id})" mask="url(#mk${id})"><rect x="-80" y="-80" width="160" height="160" fill="url(#hg${id})"/><rect x="-80" y="-80" width="160" height="160" fill="url(#sl${id})"/><rect class="scan" ${scanDelay} x="-80" y="-6" width="160" height="12" fill="${tint}" opacity=".5"/></g>`
    : `<g transform="scale(.74)" filter="url(#gl${id})"><path d="${shipPath}" fill="url(#hg${id})" stroke="${tint}" stroke-width="1.6" stroke-linejoin="round"/>
       <g clip-path="url(#cp${id})"><rect x="-100" y="-100" width="200" height="200" fill="url(#sl${id})"/><rect class="scan" ${scanDelay} x="-100" y="-6" width="200" height="12" fill="${tint}" opacity=".35"/></g>
       <path d="M0 -60 L0 74 M-14 -20 L-20 34 M14 -20 L20 34 M-58 12 L-20 26 M58 12 L20 26 M-34 74 L-16 58 M34 74 L16 58" fill="none" stroke="${tint}" stroke-width=".9" opacity=".8"/></g>`;
  return `<svg width="${size}" height="${size}" viewBox="-142 -142 284 284" role="img" aria-label="Shields ${esc(b.value)} percent${hull !== undefined ? `, hull ${hull} percent` : ''}">
    <defs>
      <linearGradient id="hg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tint}" stop-opacity=".95"/><stop offset="1" stop-color="${tint}" stop-opacity=".35"/></linearGradient>
      <pattern id="sl${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.4" fill="#000" opacity=".25"/></pattern>
      <filter id="gl${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <clipPath id="cp${id}"><path d="${shipPath}"/></clipPath>
    </defs>
    <circle r="118" fill="none" stroke="${T.line}" stroke-width="1"/>
    <g class="spin" ${spinDelay}><circle r="88" fill="none" stroke="${tint}" stroke-opacity=".35" stroke-width="1.2" stroke-dasharray="2 7"/></g>
    ${arcs}${art}
    ${hull !== undefined ? `<text x="0" y="${image ? 84 : 86}" fill="${tint}" font-family="JetBrains Mono" font-weight="600" font-size="10" text-anchor="middle" letter-spacing="1.5">HULL ${hull}%</text>` : ''}
  </svg>`;
}
