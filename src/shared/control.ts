import type { PageContext } from './pages';

/** Everything that can switch the HUD: the designer, touch blocks on the HUD and the Stream Deck plugin. */
export type ControlCommand =
  /** show or hide the HUD; without show, flip it */
  | { type: 'hud'; show?: boolean }
  /** open one page by id */
  | { type: 'page'; id: string }
  /** go forwards or backwards through the pages */
  | { type: 'step'; by: 1 | -1 }
  /** turn automatic page switching on or off; without on, flip it */
  | { type: 'auto'; on?: boolean };

export interface ControlState {
  hudVisible: boolean;
  /** id of the page on the HUD */
  page: string;
  pages: { id: string; name: string; auto?: PageContext }[];
  autoPages: boolean;
}

/** Messages from the app to a control client. */
export type ControlMessage = ({ type: 'state' } & ControlState) | { type: 'error'; message: string };

/** What the app writes to CONTROL_FILE in its data folder so that programs of the same user can find it. */
export interface ControlFile { port: number; token: string }
export const CONTROL_FILE = 'control.json';

const optBool = (v: unknown) => v === undefined || typeof v === 'boolean';

/** Checks a message from outside the app. Returns null for anything that is not a valid command. */
export function parseCommand(raw: string): ControlCommand | null {
  let m: Record<string, unknown>;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  if (m.type === 'hud' && optBool(m.show)) return { type: 'hud', show: m.show as boolean | undefined };
  if (m.type === 'auto' && optBool(m.on)) return { type: 'auto', on: m.on as boolean | undefined };
  if (m.type === 'page' && typeof m.id === 'string') return { type: 'page', id: m.id };
  if (m.type === 'step' && (m.by === 1 || m.by === -1)) return { type: 'step', by: m.by };
  return null;
}

/** Turns the data-act of a page block's touch zone into a command; null for ordinary game actions. */
export function commandFromAct(act: string): ControlCommand | null {
  if (act.startsWith('page:')) return { type: 'page', id: act.slice(5) };
  if (act === 'step:next') return { type: 'step', by: 1 };
  if (act === 'step:prev') return { type: 'step', by: -1 };
  if (act === 'auto:toggle') return { type: 'auto' };
  return null;
}
