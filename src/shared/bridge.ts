import type { ControlCommand, ControlState } from './control';
import type { LinkState, TelemetryFrame } from './frame';
import type { LogState } from './gamelog';
import type { Settings } from './settings';
import type { SyncCommand, SyncState } from './sync';
import type { SetupCommand, SetupRead } from './setups';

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
  /** what the game log and the wallet recorded since the game started */
  onLog(cb: (l: LogState) => void): void;
  getLog(): Promise<LogState>;
  /** what TalonScale Sync says; null while it isn't running */
  onSync(cb: (s: SyncState | null) => void): void;
  getSync(): Promise<SyncState | null>;
  /** asks TalonScale Sync something; resolves to a message when it could not be done */
  sync(c: SyncCommand): Promise<string | null>;
  /** lets the player pick the game folder, saves it and turns the log on; resolves to a message when there is no Game.log in it */
  pickGameFolder(): Promise<string | null>;
  /** opens the folder with the saved list of aUEC changes */
  showWalletFile(): Promise<void>;
  /** switch, create, delete or import a setup; resolves to a message for the player, if there is one */
  setup(c: SetupCommand): Promise<string | null>;
  /** asks where to save the open setup; resolves to the file, or null when the player cancelled */
  exportSetup(): Promise<{ saved: string } | { error: string } | null>;
  /** asks for a setup file and checks it; nothing changes until the import command */
  readSetup(): Promise<SetupRead | null>;
  /** RSI store ships with holo-viewer models, for picking which one a vehicle is */
  rsiShips(): Promise<{ name: string; url: string; ctm: string | null }[]>;
  /** true when the app was started with --fake-game */
  fake: boolean;
  /** 'hud' or 'designer' */
  role: string;
}
