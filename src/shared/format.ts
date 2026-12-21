export const DASH = '—';

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function int(v: number | null | undefined): string {
  return isNum(v) ? Math.round(v).toLocaleString('en-US') : DASH;
}

export function fixed(v: number | null | undefined, digits: number): string {
  return isNum(v) ? v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : DASH;
}

export function signed(v: number | null | undefined, digits = 0): string {
  if (!isNum(v)) return DASH;
  const s = fixed(Math.abs(v), digits);
  return (v >= 0 ? '+' : '-') + s;
}

/** 0..1 ratio to a whole percent number. */
export const pct = (ratio: number | null | undefined): number => (isNum(ratio) ? Math.max(0, Math.min(100, Math.round(ratio * 100))) : 0);

export function gaugePct(g: { current: number; max: number } | null | undefined): number {
  if (!g || !isNum(g.current) || !isNum(g.max) || g.max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((g.current / g.max) * 100)));
}

export function duration(seconds: number | null | undefined): string {
  if (!isNum(seconds) || seconds < 0) return DASH;
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Metres to a short value + unit pair. */
export function distance(m: number | null | undefined): [string, string] {
  if (!isNum(m)) return [DASH, ''];
  const units: [number, string][] = [[1e9, 'Gm'], [1e6, 'Mm'], [1e3, 'km']];
  for (const [d, u] of units) if (Math.abs(m) >= d) return [fixed(m / d, 2), u];
  return [int(m), 'm'];
}

export function bits(bps: number | null | undefined): string {
  if (!isNum(bps)) return DASH;
  if (bps >= 1e6) return `${fixed(bps / 1e6, 1)} Mb/s`;
  return `${int(bps / 1000)} kb/s`;
}

export function compassPoint(deg: number): string {
  const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return pts[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function clock(unixMs: number | null | undefined, utc = true): string {
  if (!isNum(unixMs) || unixMs <= 0) return DASH;
  const d = new Date(unixMs);
  const h = utc ? d.getUTCHours() : d.getHours();
  const m = utc ? d.getUTCMinutes() : d.getMinutes();
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 'ACTOR_LOCOMOTION_STATE_ON_FOOT' with prefix 'ACTOR_LOCOMOTION_STATE_' -> 'On foot'. */
export function enumLabel(v: string | null | undefined, prefix: string): string {
  if (!v) return DASH;
  const s = v.startsWith(prefix) ? v.slice(prefix.length) : v;
  if (s === 'UNSPECIFIED') return DASH;
  const t = s.replace(/_/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
