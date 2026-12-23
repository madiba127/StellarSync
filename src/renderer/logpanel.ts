import type { Tone } from '../shared/blocks';
import { LOG_ROW, logTabCols, type LogPanel } from '../shared/gamelog';
import { esc, type Theme } from './render';

/** The body of a log block: tabs, the lines of the open tab, and a footer with totals and arrows. */
export function renderLog(p: LogPanel, T: Theme, tone: (t: Tone) => string | null, cw: number): string {
  const active = p.tabs.find((t) => t.active)!;
  const mono = "'JetBrains Mono',monospace";
  const clip = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  const tabs = p.tabs.length < 2 ? '' : `<div style="display:grid;grid-template-columns:repeat(${logTabCols(cw, p.tabs.length)},minmax(0,1fr));gap:4px;flex:none">${p.tabs.map((t) =>
    `<button type="button" class="lk-zone" data-act="log:tab:${t.id}" aria-pressed="${t.active}" style="height:44px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:5px;padding:0 4px;background:${t.active ? T.accent : T.track};color:${t.active ? '#000' : T.text};border-radius:${T.chipRadius};font:700 12px/1 Montserrat,sans-serif"><span style="${clip}">${esc(t.label)}</span><span style="font:600 12px/1 ${mono};color:${t.active ? '#000' : T.muted}">${t.count || ''}</span></button>`).join('')}</div>`;
  const row = (r: LogPanel['rows'][number]) => `<div style="height:${LOG_ROW}px;box-sizing:border-box;display:flex;align-items:center;gap:10px;border-bottom:1px solid ${T.line};font:500 16px/1 'Bai Jamjuree',sans-serif">
    <span style="flex:none;font:500 13px/1 ${mono};color:${T.muted}">${esc(r.time)}</span>
    ${r.kind ? `<span style="flex:none;width:82px;font:600 12px/1 ${mono};color:${tone(r.tone) || T.accent};${clip}">${esc(r.kind)}</span>` : ''}
    <span style="flex:1 1 auto;min-width:0;font-weight:600;line-height:1.3;color:${(active.id === 'money' && tone(r.tone)) || T.text};${clip}">${esc(r.text)}</span>
    ${r.note ? `<span style="flex:0 ${r.note.length > 10 ? 1 : 0} auto;max-width:45%;line-height:1.3;font-size:14px;color:${T.muted};${clip}">${esc(r.note)}</span>` : ''}</div>`;
  const list = p.empty ? `<div style="margin:auto;text-align:center;font:500 16px/1.4 'Bai Jamjuree',sans-serif;color:${T.muted}">${esc(p.empty)}</div>` : p.rows.map(row).join('');
  const arrow = (dir: 'newer' | 'older', on: boolean) => {
    const d = dir === 'newer' ? 'M4 14 L10 7 L16 14' : 'M4 7 L10 14 L16 7';
    return `<button type="button" class="lk-zone" aria-label="${dir === 'newer' ? 'Newer' : 'Older'}"${on ? ` data-act="log:${dir}:${active.id}:${p.page}"` : ' disabled'} style="width:64px;height:44px;display:flex;align-items:center;justify-content:center;background:${T.track};border-radius:${T.chipRadius};opacity:${on ? 1 : 0.35}"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}" fill="none" stroke="${T.text}" stroke-width="2.5"/></svg></button>`;
  };
  const total = p.total ? `<span style="font:700 17px/1 ${mono};white-space:nowrap"><span style="color:${T.ok}">${esc(p.total.up)}</span>&ensp;<span style="color:${T.bad}">${esc(p.total.down)}</span></span>` : '';
  const foot = `<div style="height:44px;flex:none;display:flex;align-items:center;gap:6px">${total}
    <span style="margin-left:auto;margin-right:6px;font:500 13px/1 ${mono};color:${T.muted};white-space:nowrap">${p.of ? `${p.from}–${p.to} of ${p.of}` : ''}</span>${arrow('newer', p.newer)}${arrow('older', p.older)}</div>`;
  return `<div style="width:100%;height:100%;min-height:0;display:flex;flex-direction:column;gap:6px">${tabs}<div style="flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column">${list}</div>${foot}</div>`;
}
