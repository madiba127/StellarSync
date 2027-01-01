import { contextBridge, ipcRenderer } from 'electron';
import type { HudBridge } from '../shared/bridge';

const on = (channel: string) => (cb: (v: never) => void) => {
  ipcRenderer.on(channel, (_e, v) => cb(v as never));
};

const role = process.argv.find((a) => a.startsWith('--hud-role='))?.slice('--hud-role='.length) ?? 'hud';

const bridge: HudBridge = {
  onFrame: on('frame'),
  onLink: on('link'),
  onSettings: on('settings'),
  onEvent: on('game-event'),
  onControl: on('control'),
  getControl: () => ipcRenderer.invoke('control:get'),
  control: (c) => ipcRenderer.invoke('control:run', c),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  listDisplays: () => ipcRenderer.invoke('displays:list'),
  listActions: () => ipcRenderer.invoke('actions:list'),
  trigger: (action, holdMs) => ipcRenderer.invoke('actions:trigger', action, holdMs),
  shipArt: (c) => ipcRenderer.invoke('ship:art', c),
  pickShipImage: (c) => ipcRenderer.invoke('ship:pick', c),
  clearShipImage: (c) => ipcRenderer.invoke('ship:clear', c),
  onLog: on('log'),
  onSync: on('sync'),
  getSync: () => ipcRenderer.invoke('sync:get'),
  sync: (c) => ipcRenderer.invoke('sync:run', c),
  getLog: () => ipcRenderer.invoke('log:get'),
  pickGameFolder: () => ipcRenderer.invoke('log:pick'),
  showWalletFile: () => ipcRenderer.invoke('wallet:show'),
  setup: (c) => ipcRenderer.invoke('setup:run', c),
  exportSetup: () => ipcRenderer.invoke('setup:export'),
  readSetup: () => ipcRenderer.invoke('setup:read'),
  rsiShips: () => ipcRenderer.invoke('ships:rsi'),
  fake: process.argv.includes('--hud-fake'),
  role,
};

contextBridge.exposeInMainWorld('hud', bridge);
