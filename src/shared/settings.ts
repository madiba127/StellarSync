import type { Layout } from './layout';

export interface Settings {
  host: string;
  port: number;
  passphrase: string;
  /** Electron display id the HUD opens on; null = the first display that is not the primary one, else primary */
  hudDisplayId: number | null;
  /** show the HUD in a normal window instead of full screen on its display */
  hudWindowed: boolean;
  /** allow touch actions to send TriggerGameAction (the game also needs Telemetry Actions turned on) */
  actionsEnabled: boolean;
  layouts: Layout[];
  activeLayout: string;
  /** player's own ship pictures: class_name -> absolute image path */
  shipImages: Record<string, string>;
  /** class_name -> RSI ship page path (e.g. /pledge/ships/gladius/Gladius), for the hologram download */
  shipLinks: Record<string, string>;
  /** download ship models from robertsspaceindustries.com to draw holograms; off until the player turns it on */
  rsiHolograms: boolean;
}

export const DEFAULT_SETTINGS: Omit<Settings, 'layouts' | 'activeLayout'> = {
  host: '127.0.0.1',
  port: 2942,
  passphrase: '',
  hudDisplayId: null,
  hudWindowed: false,
  actionsEnabled: false,
  shipImages: {},
  shipLinks: {},
  rsiHolograms: false,
};
