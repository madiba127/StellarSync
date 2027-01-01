import type { Tone } from '../shared/blocks';
import { SYNC_BUTTON, SYNC_GAP, SYNC_ROW, type SyncPanel, type SyncRow } from '../shared/sync';
import { esc, type Theme } from './render';

/** The body of the Rank plan and Sync blocks: a title with a bar, rows with buttons, and buttons below. */
export function renderSync(p: SyncPanel, T: Theme, tone: (t: Tone) => string | null, cw: number, ch: number): string {
  const mono = "'JetBrains Mono',monospace", body = "'Bai Jamjuree',sans-serif", head = 'Montserrat,sans-serif';
  const clip = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  const narrow = cw < 3, small = ch < 2;
  const button = (b: { label: string; act?: string; off?: boolean; main?: boolean; aria?: string }, style: string) =>
    `<button type="button" class="lk-zone"${b.off || !b.act ? ' disabled' : ` data-act="${esc(b.act)}"`}${b.aria ? ` aria-label="${esc(b.aria)}"` : ''} style="height:${SYNC_BUTTON}px;box-sizing:border-box;padding:0 8px;background:${b.main ? T.accent : T.track};color:${b.main ? '#000' : T.text};border:1px solid ${b.main ? T.accent : T.line};border-radius:${T.chipRadius};font:700 ${narrow ? 14 : 16}px/1.1 ${head};opacity:${b.off ? 0.4 : 1};${style}">${esc(b.label)}</button>`;
  const words = (title: string, sub: string) => `<span style="flex:1;min-width:0;text-align:left"><span style="display:block;font:600 ${narrow ? 16 : 18}px/1.3 ${head};color:${T.text};${clip}">${esc(title)}</span>
    <span style="display:block;font:500 ${narrow ? 14 : 15}px/1.35 ${body};color:${T.muted};${clip}">${esc(sub)}</span></span>`;
  const row = (r: SyncRow) => {
    const end = (color: string) => `<span style="flex:none;font:600 ${narrow ? 14 : 16}px/1 ${mono};color:${color};white-space:nowrap">${esc(r.end)}</span>`;
    if (r.whole) return `<button type="button" class="lk-zone" data-act="${esc(r.act)}" aria-pressed="${!!r.on}" style="flex:none;height:${SYNC_ROW - 6}px;margin-bottom:6px;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:0 14px;background:${T.track};border:2px solid ${r.on ? T.accent : T.line};border-radius:${T.chipRadius}">${words(r.title, r.sub)}${end(T.text)}</button>`;
    return `<div style="flex:none;height:${SYNC_ROW}px;box-sizing:border-box;display:flex;align-items:center;gap:${narrow ? 8 : 14}px;border-top:1px solid ${T.line}">
      ${r.lead ? `<span style="flex:none;min-width:${narrow ? 34 : 48}px;font:700 ${narrow ? 18 : 24}px/1 ${head};color:${T.accent}">${esc(r.lead)}</span>` : ''}${words(r.title, r.sub)}
      ${r.act ? button({ label: r.end, act: r.act, main: !!r.lead, aria: r.aria }, `flex:none;width:${r.lead ? (narrow ? 84 : 116) : narrow ? 118 : 150}px`) : end(tone(r.tone) || T.muted)}</div>`;
  };
  const arrow = (dir: 'prev' | 'next', act?: string) => `<button type="button" class="lk-zone" aria-label="${dir === 'prev' ? 'Rows before' : 'More rows'}"${act ? ` data-act="${esc(act)}"` : ' disabled'} style="flex:none;width:${narrow ? 44 : 52}px;height:${SYNC_BUTTON}px;display:flex;align-items:center;justify-content:center;background:${T.track};border-radius:${T.chipRadius};opacity:${act ? 1 : 0.35}"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="${dir === 'prev' ? 'M4 14 L10 7 L16 14' : 'M4 7 L10 14 L16 7'}" fill="none" stroke="${T.text}" stroke-width="2.5"/></svg></button>`;

  const n = T.segments, pct = p.pct ?? 0;
  const bar = p.pct === undefined ? '' : `<div role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" style="height:10px;margin-top:8px;background:${T.track};display:flex;gap:${n === 1 ? 0 : 3}px">${n === 1
    ? `<div style="width:${pct.toFixed(1)}%;background:${T.accent}"></div>` : Array.from({ length: n }, (_, i) => `<div style="flex:1;background:${i < Math.round(pct / 10) ? T.accent : 'rgba(0,0,0,.25)'}"></div>`).join('')}</div>`;
  const title = p.title === undefined ? '' : `<div style="flex:none;height:68px"><div style="display:flex;align-items:flex-end;gap:12px"><span style="flex:1;min-width:0;text-align:left"><span style="display:block;font:700 ${narrow ? 17 : 22}px/1.25 ${head};color:${T.text};${clip}">${esc(p.title)}</span>
    <span style="display:block;font:500 15px/1.3 ${body};color:${T.muted};${clip}">${esc(p.sub)}</span></span>${p.value ? `<span style="flex:none;font:600 ${narrow ? 15 : 21}px/1.3 ${mono};color:${T.text};white-space:nowrap">${esc(p.value)}</span>` : ''}</div>${bar}</div>`;
  const stats = !p.stats ? '' : `<div style="flex:none;display:flex;gap:${SYNC_GAP}px">${p.stats.map((s) => `<div style="flex:1;min-width:0;padding:${small ? '6px 10px' : '9px 14px'};background:${T.track};border-radius:${T.chipRadius};text-align:left"><div style="font:700 ${small ? 24 : 32}px/1.1 ${T.valFamily};color:${T.text}">${esc(s.value)}</div><div style="font:500 ${small ? 14 : 16}px/1.25 ${body};color:${T.muted};${clip}">${esc(s.label)}</div></div>`).join('')}</div>`;
  const lines = !p.lines ? '' : `<div style="flex:1;min-height:0;overflow:hidden;text-align:left">${p.lines.map((l) => `<div style="font:${l.strong ? 600 : 500} ${l.strong ? 18 : 16}px/1.4 ${body};color:${tone(l.tone) || (l.strong ? T.text : T.muted)};${clip}">${esc(l.text)}</div>`).join('')}</div>`;
  const message = p.message ? `<div style="margin:auto;max-width:480px;text-align:center;font:500 ${small ? 15 : 17}px/1.4 ${body};color:${T.muted}">${esc(p.message)}</div>` : '';
  const list = p.rows || (p.message && p.title !== undefined) ? `<div style="flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column">${message || p.rows!.map(row).join('')}</div>` : message;
  const foot = !p.buttons.length && !p.pages ? '' : `<div style="flex:none;display:flex;align-items:center;gap:${SYNC_GAP}px">${p.buttons.map((b) => button(b, 'flex:1;min-width:0')).join('')}${p.pages ? `${arrow('prev', p.pages.prev)}${arrow('next', p.pages.next)}` : ''}</div>`;
  return `<div style="width:100%;height:100%;min-height:0;display:flex;flex-direction:column;gap:${SYNC_GAP}px">${title}${stats}${lines}${list}${foot}</div>`;
}
