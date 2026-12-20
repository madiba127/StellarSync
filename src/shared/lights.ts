/** Indicator light colours: one palette for the whole HUD, with optional overrides per block. */

export type LightState = 'on' | 'moving' | 'caution' | 'warning' | 'armed' | 'off';
export type Palette = Record<LightState, string>;

export const LIGHT_STATES: { id: LightState; name: string; use: string }[] = [
  { id: 'on', name: 'On', use: 'switched on, deployed, ready' },
  { id: 'moving', name: 'Moving', use: 'gear, doors and VTOL travelling, quantum spooling' },
  { id: 'caution', name: 'Caution', use: 'needs attention: low fuel, overheat' },
  { id: 'warning', name: 'Warning', use: 'danger: hull damage, missile, eject fired' },
  { id: 'armed', name: 'Armed', use: 'while you hold a hold-to-confirm button' },
  { id: 'off', name: 'Off', use: 'the unlit lamp glass' },
];

export const LIGHT_PRESETS: { id: string; name: string; palette: Palette }[] = [
  { id: 'aircraft', name: 'Aircraft', palette: { on: '#3ddc84', moving: '#f2d541', caution: '#ff9a1a', warning: '#ff4545', armed: '#ff8a1f', off: '#1e2a24' } },
  { id: 'starcitizen', name: 'Star Citizen', palette: { on: '#36d6ff', moving: '#f2d541', caution: '#ff9a1a', warning: '#ff4f64', armed: '#ff8a3d', off: '#16303f' } },
  { id: 'night', name: 'Night (dim)', palette: { on: '#2f8f5a', moving: '#a88f2a', caution: '#b8641a', warning: '#b83232', armed: '#b0561e', off: '#141414' } },
  { id: 'colourblind', name: 'Colour-blind safe', palette: { on: '#3b9cff', moving: '#e8e8e8', caution: '#ffc20a', warning: '#e66100', armed: '#ff9f40', off: '#1a2230' } },
];

export interface LightSettings {
  /** the preset last picked; 'custom' once any colour was changed by hand */
  preset: string;
  palette: Palette;
}

export const DEFAULT_LIGHTS: LightSettings = { preset: 'aircraft', palette: { ...LIGHT_PRESETS[0].palette } };

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (s: unknown): s is string => typeof s === 'string' && HEX.test(s);

/** The global palette with a block's own colours laid over it. Bad values fall back to the preset. */
export function effectivePalette(global: Palette | undefined, own?: Partial<Palette>): Palette {
  const base = { ...DEFAULT_LIGHTS.palette };
  for (const s of LIGHT_STATES) {
    const g = global?.[s.id];
    if (isHex(g)) base[s.id] = g;
    const o = own?.[s.id];
    if (isHex(o)) base[s.id] = o;
  }
  return base;
}

/** CSS custom properties for a palette, set on a block's root so its lamps can use var(--l-on) and so on. */
export function paletteVars(p: Palette): string {
  return LIGHT_STATES.map((s) => `--l-${s.id}:${p[s.id]}`).join(';');
}
