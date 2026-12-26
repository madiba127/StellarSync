import type { AlertSettings } from './alerts';
import type { Layout } from './layout';
import { DEFAULT_LIGHTS, type LightSettings } from './lights';
import type { Setup, SetupInfo } from './setups';

export interface Settings {
  host: string;
  port: number;
  passphrase: string;
  /** Electron display id picked for the open setup; null = a display of the setup's size, see displayFor */
  hudDisplayId: number | null;
  /** show the HUD in a normal window instead of full screen on its display */
  hudWindowed: boolean;
  /** allow touch actions to send TriggerGameAction (the game also needs Telemetry Actions turned on) */
  actionsEnabled: boolean;
  /** the open setup; layouts, activeLayout and hudDisplayId are its pages, page and display */
  setup: SetupInfo;
  /** the other setups. The main process owns these: they change through setup commands, not saves */
  otherSetups: Setup[];
  layouts: Layout[];
  /** the page on the HUD. The main process owns this and autoPages: they change through control commands, not saves */
  activeLayout: string;
  /** open the ship or on-foot page by itself when the player boards or leaves a ship */
  autoPages: boolean;
  /** player's own ship pictures: class_name -> absolute image path */
  shipImages: Record<string, string>;
  /** class_name -> RSI ship page path (e.g. /pledge/ships/gladius/Gladius), for the hologram download */
  shipLinks: Record<string, string>;
  /** download ship models from robertsspaceindustries.com to draw holograms; off until the player turns it on */
  rsiHolograms: boolean;
  /** indicator light colours for every block; a block can override them in its opts.lights */
  lights: LightSettings;
  /** master caution and warning rules, by rule id; missing rules use their defaults */
  alerts: AlertSettings;
  /** follow Game.log for the Log block; off until the player turns it on */
  watchLog: boolean;
  /** the folder that holds Game.log, e.g. ...\StarCitizen\LIVE */
  gameFolder: string;
}

export const DEFAULT_SETTINGS: Omit<Settings, 'layouts' | 'activeLayout' | 'setup' | 'otherSetups'> = {
  host: '127.0.0.1',
  port: 2942,
  passphrase: '',
  hudDisplayId: null,
  hudWindowed: false,
  actionsEnabled: false,
  autoPages: true,
  shipImages: {},
  shipLinks: {},
  rsiHolograms: false,
  lights: DEFAULT_LIGHTS,
  alerts: {},
  watchLog: false,
  gameFolder: 'C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE',
};
