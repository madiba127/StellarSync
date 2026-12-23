import type { ControlCommand, ControlState } from './control';
import type { LinkState, TelemetryFrame } from './frame';
import type { Settings } from './settings';

export interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  primary: boolean;
}

export interface ShipArt {
  className: string;
  /** data: URL of the picture to draw (white-on-transparent works best), or null when there is none yet */
  url: string | null;
  source: 'player' | 'rsi' | 'none';
  /** why there is no picture, for the designer */
  note?: string;
}

export interface ActionInfo { action_name: string; category: string; holdable: boolean; label?: string; hold_to_confirm?: boolean }

/** What the preload script exposes on window.hud. */
export interface HudBridge {
  onFrame(cb: (f: TelemetryFrame) => void): void;
  onLink(cb: (l: LinkState) => void): void;
  onSettings(cb: (s: Settings) => void): void;
  onEvent(cb: (e: { at: number; type: string }) => void): void;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  listDisplays(): Promise<DisplayInfo[]>;
  listActions(): Promise<ActionInfo[]>;
  trigger(action: string, holdMs?: number): Promise<{ status: string; message: string }>;
  shipArt(className: string): Promise<ShipArt>;
  pickShipImage(className: string): Promise<ShipArt>;
  clearShipImage(className: string): Promise<ShipArt>;
  /** which page is on the HUD, whether it is shown, and automatic switching */
  onControl(cb: (c: ControlState) => void): void;
  getControl(): Promise<ControlState>;
  /** show, hide or change page; resolves to a message when it could not be done */
  control(c: ControlCommand): Promise<string | null>;
  /** RSI store ships with holo-viewer models, for picking which one a vehicle is */
  rsiShips(): Promise<{ name: string; url: string; ctm: string | null }[]>;
  /** true when the app was started with --fake-game */
  fake: boolean;
  /** 'hud' or 'designer' */
  role: string;
}
