import type { ThemeName } from '../shared/layout';

/** Which theme a button drawing was first made for: aircraft style for Cockpit, space style for Deep Space. */
export type Family = 'aircraft' | 'space';

/**
 * Surface of the drawn blocks (looks.ts) in each theme, as --s-* custom properties. A drawing keeps its own
 * colours wherever a property is not set, so its home theme sets none. Lamps are not here: they follow the light colours.
 */
interface Skin {
  /** face, its border and corners */
  bg: string; bd: string; bw: string; rad: string; sh: string; clip: string;
  /** section frame background; it must differ from the blocks on it */
  panel: string;
  /** text: name of the block, other wording, secondary wording, readings */
  lbl: string; txt: string; mut: string; val: string;
  /** unlit lines, unlit icons, recesses, raised keys, inner faces, accent */
  dim: string; ico: string; well: string; key: string; face: string; acc: string;
  /** lettering for names, and whether the corner screws show */
  lf: string; screws: string;
}

const SKINS: Record<ThemeName, Skin> = {
  terminal: {
    bg: 'linear-gradient(180deg,#2c4050,#1c2a36)', bd: 'rgba(160,200,225,.2)', bw: '1px', rad: '0px', sh: 'none', clip: 'none', panel: '#121c25',
    lbl: '#ffffff', txt: '#e6eef4', mut: '#9fb4c3', val: '#e6eef4', dim: '#4f6a7c', ico: '#9fb4c3', well: '#0f1a23', key: 'rgba(70,98,120,.4)',
    face: '#16232e', acc: '#5fd0e8', lf: 'Montserrat', screws: 'none',
  },
  tiles: {
    bg: '#070b10', bd: '#3f8fd8', bw: '2px', rad: '14px', sh: 'none', clip: 'none', panel: '#0d141c',
    lbl: '#cfe6ff', txt: '#ffffff', mut: '#8aa4bd', val: '#ffffff', dim: '#2b4964', ico: '#7fa3c6', well: '#14202c', key: '#111b26',
    face: '#0d151e', acc: '#3f8fd8', lf: 'Montserrat', screws: 'none',
  },
  deepspace: {
    bg: '#0f2c3e', bd: 'transparent', bw: '0px', rad: '0px', sh: 'none', clip: 'polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)', panel: '#0a1d29',
    lbl: '#54adf7', txt: '#ffffff', mut: '#a1b7c5', val: '#ffffff', dim: '#1e577b', ico: '#add3eb', well: '#0a1d29', key: '#163a52',
    face: '#0a1d29', acc: '#54adf7', lf: "'JetBrains Mono'", screws: 'none',
  },
  cockpit: {
    bg: 'linear-gradient(180deg,#24292e 0%,#1a1e22 55%,#15181b 100%)', bd: '#353c43', bw: '1px', rad: '14px', sh: 'inset 0 1px 0 #ffffff14,inset 0 -2px 6px #00000080', clip: 'none', panel: '#1a1e22',
    lbl: '#f2f5f7', txt: '#eef2f4', mut: '#8b959d', val: '#eef2f4', dim: '#4a545c', ico: '#9aa5ad', well: '#0b0d0f', key: 'linear-gradient(180deg,#30363c,#1d2125)',
    face: '#121518', acc: '#4fd0f0', lf: "'Bai Jamjuree'", screws: 'contents',
  },
};

const HOME: Record<Family, ThemeName> = { aircraft: 'cockpit', space: 'deepspace' };

/** CSS custom properties that dress a drawing of this family in a theme. */
export const skinVars = (theme: ThemeName, family: Family): string =>
  HOME[family] === theme ? '' : Object.entries(SKINS[theme]).map(([k, v]) => `--s-${k}:${v}`).join(';');
