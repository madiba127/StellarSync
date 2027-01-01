import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, Menu, app, dialog, ipcMain, screen, shell } from 'electron';
import type { DisplayInfo, ShipArt } from '../shared/bridge';
import type { LinkState, TelemetryFrame } from '../shared/frame';
import { CONTROL_FILE, type ControlCommand, type ControlState } from '../shared/control';
import { upgradeLayout } from '../shared/layout';
import { ContextTracker, pageFor, stepPage } from '../shared/pages';
import { WalletWatch, mergeEntries, type LogEntry, type LogState } from '../shared/gamelog';
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings';
import { addSetup, deleteSetup, displayFor, ensureSetup, exportSetup, importSetup, newSetup, readSetup, switchSetup, type SetupCommand } from '../shared/setups';
import { SYNC_BLOCKS } from '../shared/blocks';
import { SYNC_FILE, SYNC_FOLDER, type SyncCommand } from '../shared/sync';
import fallbackActions from '../shared/actions-fallback.json';
import { startControlServer, type ControlServer } from './control';
import { GameLogWatcher, defaultGameFolder, findGameLog } from './gamelog';
import { SYNC_OFF, SyncLink, type SyncSource } from './synclink';
import { TelemetryClient } from './telemetry';
import { WalletFile } from './wallet';
import { createShipArtStore } from './ships';

// Paths: compiled to dist/main/main/main.js, app root is three levels up.
const ROOT = path.resolve(__dirname, '../../..');
const PROTO_DIR = path.join(ROOT, 'proto');
const VENDOR_DIR = path.join(ROOT, 'vendor/openctm');
const RENDERER = path.join(ROOT, 'dist/renderer');
const FAKE = process.argv.includes('--fake-game');

let settings: Settings;
let settingsFile: string;
let designer: BrowserWindow | null = null;
let hud: BrowserWindow | null = null;
let telemetry: TelemetryClient;
let control: ControlServer | null = null;
const place = new ContextTracker();
let lastFrame: TelemetryFrame | null = null;
let lastLink: LinkState = { status: 'disconnected' };
/** In --fake-game mode, the connection and log settings saved to disk stay the player's real ones. */
let realConnection: Pick<Settings, 'host' | 'port' | 'passphrase' | 'actionsEnabled' | 'watchLog' | 'gameFolder'> | null = null;
const shipArt = createShipArtStore(path.join(app.getPath('userData'), 'cache'), VENDOR_DIR);

function loadSettings(): Settings {
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  } catch { /* first run */ }
  const s: Settings = { ...DEFAULT_SETTINGS, gameFolder: defaultGameFolder(), layouts: [], activeLayout: '', ...saved } as Settings;
  if (s.layouts.map(upgradeLayout).some(Boolean)) {
    // an older version cannot read the finer grid, so keep what it had
    try { fs.copyFileSync(settingsFile, path.join(app.getPath('userData'), 'settings-before-0.4.json')); } catch { /* the pages still work */ }
    fs.writeFileSync(settingsFile, JSON.stringify(s, null, 2));
  }
  ensureSetup(s, displays());
  if (!s.layouts.some((l) => l.id === s.activeLayout)) s.activeLayout = s.layouts[0].id;
  return s;
}

function saveSettings(next: Settings): void {
  settings = next;
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(realConnection ? { ...settings, ...realConnection } : settings, null, 2));
  for (const w of [designer, hud]) w?.webContents.send('settings', settings);
  pushControl();
  placeSync();
}

// ---------- pages and showing the HUD ----------

const hudVisible = () => !!hud && hud.isVisible() && !hud.isMinimized();

function controlState(): ControlState {
  return {
    hudVisible: hudVisible(),
    page: settings.activeLayout,
    pages: settings.layouts.map((l) => ({ id: l.id, name: l.name, ...(l.auto ? { auto: l.auto } : {}) })),
    autoPages: settings.autoPages,
  };
}

let lastControl = '';
function pushControl(): void {
  const s = controlState();
  const key = JSON.stringify(s);
  if (key === lastControl) return;
  lastControl = key;
  for (const w of [designer, hud]) w?.webContents.send('control', s);
  control?.push();
}

function showPage(id: string): string | null {
  if (!settings.layouts.some((l) => l.id === id)) return 'That page no longer exists.';
  if (settings.activeLayout !== id) saveSettings({ ...settings, activeLayout: id });
  return null;
}

/** Every way of switching the HUD ends up here: designer, touch blocks and Stream Deck. Returns what went wrong, if anything. */
function runCommand(c: ControlCommand): string | null {
  switch (c.type) {
    case 'hud': {
      const show = c.show ?? !hudVisible();
      hudWanted = show;
      if (show) openHud();
      else hud?.hide();
      return null;
    }
    case 'page': return showPage(c.id);
    case 'step': return showPage(stepPage(settings.layouts, settings.activeLayout, c.by)!.id);
    case 'auto': {
      const autoPages = c.on ?? !settings.autoPages;
      const now = autoPages && !settings.autoPages ? pageFor(settings.layouts, place.current) : undefined;
      saveSettings({ ...settings, autoPages, ...(now ? { activeLayout: now.id } : {}) });
      return null;
    }
  }
}

// ---------- TalonScale Sync ----------

let sync: SyncSource | null = null;
function pushSync(): void {
  for (const w of [designer, hud]) w?.webContents.send('sync', sync?.state ?? null);
}

/** Looks for the TalonScale Sync app only while one of its blocks is on a page. */
function placeSync(): void {
  const wanted = settings.layouts.some((l) => l.items.some((i) => SYNC_BLOCKS.has(i.block)));
  if (FAKE || wanted === !!sync) return;
  if (!wanted) { sync!.stop(); sync = null; return pushSync(); }
  const link = new SyncLink(path.join(app.getPath('appData'), SYNC_FOLDER, SYNC_FILE));
  sync = link;
  link.on('change', pushSync);
  link.start();
}

// ---------- game log and wallet ----------

const gameLog = new GameLogWatcher();
const wallet = new WalletWatch();
let walletFile: WalletFile;
let money: LogEntry[] = [];

/** The log block covers this game session; without a log to say when that began, it covers today. */
const sessionStart = () => gameLog.startedAt ?? new Date().setHours(0, 0, 0, 0);
const logState = (): LogState => ({ status: gameLog.status, entries: mergeEntries(gameLog.entries, money) });
function pushLog(): void {
  const s = logState();
  for (const w of [designer, hud]) w?.webContents.send('log', s);
}
let moneySince = NaN;
function refreshLog(): void {
  const since = sessionStart();
  if (since !== moneySince) money = walletFile.load(moneySince = since);
  pushLog();
}
gameLog.on('change', refreshLog);
gameLog.on('session', refreshLog);

function watchLog(): void {
  if (settings.watchLog) gameLog.start(settings.gameFolder);
  else gameLog.stop();
}

function trackWallet(f: TelemetryFrame): void {
  const s = f.actor?.state;
  const e = wallet.update(s?.uec_balance, Date.now(), s?.player_name);
  if (!e) return;
  try {
    walletFile.add(e);
  } catch (err) {
    console.error('Could not save the aUEC change:', (err as Error).message);
  }
  money.push(e);
  pushLog();
}

function displays(): DisplayInfo[] {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: d.label || `Display ${i + 1}`,
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
    primary: d.id === primary,
  }));
}

/** Whether the player wants the HUD on screen. It can be wanted while its screen is not connected. */
let hudWanted = true;
let hudKey = '';

/** Where the HUD goes. Without its screen it is a preview window on the main display, which only opens when asked for. */
function hudPlace(): { display: Electron.Display; windowed: boolean; preview: boolean; key: string } {
  const { width, height } = settings.setup.screen;
  const on = displayFor(displays(), settings.hudDisplayId, settings.setup.screen);
  const display = screen.getAllDisplays().find((d) => d.id === on?.id);
  const windowed = settings.hudWindowed || !display;
  return {
    display: display ?? screen.getPrimaryDisplay(), windowed, preview: !display && !settings.hudWindowed,
    key: windowed ? `window:${display?.id}:${width}x${height}` : `full:${display!.id}`,
  };
}

/** Moves, opens or closes the HUD after the setup, the picked display or the connected displays changed. */
function placeHud(): void {
  const { key, preview } = hudPlace();
  if (hud && key === hudKey) return;
  const old = hud;
  const wasPreview = !!old && hudKey.startsWith('window:undefined');
  hud = null;
  if (hudWanted && (!preview || wasPreview)) openHud();
  old?.destroy();
  pushControl();
}

function load(win: BrowserWindow, page: 'hud' | 'designer'): void {
  if (process.env.VITE_DEV_URL) void win.loadURL(`${process.env.VITE_DEV_URL}/${page}/`);
  else void win.loadFile(path.join(RENDERER, page, 'index.html'));
}

const webPrefs = (role: string): Electron.WebPreferences => ({
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  sandbox: false,
  nodeIntegration: false,
  additionalArguments: [`--hud-role=${role}`, ...(FAKE ? ['--hud-fake'] : [])],
});

function openDesigner(): void {
  const primary = screen.getPrimaryDisplay();
  designer = new BrowserWindow({
    title: 'StellarSync Designer · unofficial · for Star Citizen',
    x: primary.workArea.x + 40, y: primary.workArea.y + 40,
    width: Math.min(1600, primary.workArea.width - 80), height: Math.min(980, primary.workArea.height - 80),
    backgroundColor: '#050e15',
    webPreferences: webPrefs('designer'),
  });
  load(designer, 'designer');
  designer.on('closed', () => {
    designer = null;
    app.quit();
  });
}

/** Shows the HUD without taking the keyboard away from the game. Touching it does not either (Windows). */
function openHud(): void {
  if (hud) {
    if (hud.isMinimized()) hud.restore();
    hud.showInactive();
    return;
  }
  const at = hudPlace();
  hudKey = at.key;
  const b = at.display.bounds;
  const w = new BrowserWindow({
    title: 'StellarSync HUD',
    x: b.x, y: b.y, width: b.width, height: b.height,
    show: false,
    // Windows would otherwise make the HUD the active window on every touch, and the game would lose the keyboard and mouse.
    // Do not add backgroundThrottling: false to this window: together they stop touches after hide and show (electron#56379).
    // Windows only: on Linux this takes the window away from the window manager and can break full screen.
    ...(process.platform === 'win32' ? { focusable: false } : {}),
    frame: at.windowed,
    fullscreen: !at.windowed,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: webPrefs('hud'),
  });
  hud = w;
  if (at.windowed) {
    const { width, height } = settings.setup.screen;
    const fit = Math.min((b.width * 0.6) / width, (b.height * 0.6) / height);
    w.setContentBounds({ x: b.x + 40, y: b.y + 60, width: Math.round(width * fit), height: Math.round(height * fit) });
  }
  load(w, 'hud');
  w.webContents.on('did-finish-load', () => w.webContents.send('link', lastLink));
  w.on('show', pushControl);
  w.on('hide', pushControl);
  w.on('minimize', pushControl);
  w.on('restore', pushControl);
  w.on('closed', () => {
    if (hud === w) { hud = null; hudWanted = false; }
    pushControl();
  });
  w.showInactive();
}

const SETUP_FILTER = [{ name: 'StellarSync setup', extensions: ['json'] }];

function connect(): void {
  telemetry.start({ host: settings.host, port: settings.port, passphrase: settings.passphrase });
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:save', (_e, next: Settings) => {
    const prev = settings;
    // a save that was on its way while another setup opened would put the old pages in the new setup
    if (next.setup.id !== prev.setup.id) return;
    // the designer may hold an older page or auto setting than a Stream Deck press just chose, so keep ours
    const activeLayout = next.layouts.some((l) => l.id === prev.activeLayout) ? prev.activeLayout : next.layouts[0].id;
    saveSettings({ ...next, activeLayout, autoPages: prev.autoPages, otherSetups: prev.otherSetups });
    if (prev.host !== next.host || prev.port !== next.port || prev.passphrase !== next.passphrase) connect();
    if (prev.watchLog !== next.watchLog || prev.gameFolder !== next.gameFolder) watchLog();
    placeHud();
  });
  ipcMain.handle('setup:run', (_e, c: SetupCommand): string | null => {
    const lost = (n: number) => (n ? `${n} block${n > 1 ? 's' : ''} did not fit on that screen and ${n > 1 ? 'were' : 'was'} left out of the copy.` : null);
    let note: string | null = null;
    if (c.type === 'switch') saveSettings(switchSetup(settings, c.id));
    else if (c.type === 'delete') saveSettings(deleteSetup(settings));
    else if (c.type === 'import') saveSettings(importSetup(settings, c.file, c.takeColours));
    else {
      const { setup, dropped } = newSetup(settings, c.name, c.screen, c.hudDisplayId, c.start);
      saveSettings(addSetup(settings, setup));
      note = lost(dropped);
    }
    placeHud();
    return note;
  });
  ipcMain.handle('setup:export', async () => {
    const name = settings.setup.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/\.+$/, '') || 'setup';
    const r = await dialog.showSaveDialog(designer!, {
      title: 'Export this setup', defaultPath: path.join(app.getPath('documents'), `StellarSync ${name}.json`), filters: SETUP_FILTER,
    });
    if (r.canceled || !r.filePath) return null;
    try {
      fs.writeFileSync(r.filePath, JSON.stringify(exportSetup(settings), null, 2));
      return { saved: r.filePath };
    } catch (e) {
      return { error: `The setup could not be saved there: ${(e as Error).message}` };
    }
  });
  ipcMain.handle('setup:read', async () => {
    const r = await dialog.showOpenDialog(designer!, { title: 'Import a setup', filters: SETUP_FILTER, properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    try {
      if (fs.statSync(r.filePaths[0]).size > 10_000_000) return { error: 'That file is not a StellarSync setup.' };
      return readSetup(fs.readFileSync(r.filePaths[0], 'utf8'));
    } catch (e) {
      return { error: `That file could not be read: ${(e as Error).message}` };
    }
  });
  ipcMain.handle('displays:list', () => displays());
  ipcMain.handle('actions:list', async () => {
    const fallback = (fallbackActions as { name: string; category: string; label: string; hold_to_confirm: boolean }[]);
    const meta = new Map(fallback.map((a) => [a.name, a]));
    try {
      const live = await telemetry.listActions();
      if (live.length) return live.map((a) => ({ ...a, label: meta.get(a.action_name)?.label, hold_to_confirm: meta.get(a.action_name)?.hold_to_confirm }));
    } catch { /* game not running or actions off: use the bundled list */ }
    return fallback.map((a) => ({ action_name: a.name, category: a.category, holdable: false, label: a.label, hold_to_confirm: a.hold_to_confirm }));
  });
  ipcMain.handle('actions:trigger', async (_e, action: string, holdMs?: number) => {
    if (!settings.actionsEnabled) return { status: 'DISABLED', message: 'Touch actions are off in the designer settings.' };
    try {
      return await telemetry.trigger(action, holdMs);
    } catch (e) {
      return { status: 'ERROR', message: (e as Error).message };
    }
  });
  const artFor = (className: string): Promise<ShipArt> => {
    const name = lastFrame?.vehicle?.state?.class_name === className ? lastFrame.vehicle.state.name : className;
    return shipArt.art(className, name, settings.shipLinks, settings.shipImages, settings.rsiHolograms);
  };
  ipcMain.handle('ship:art', (_e, className: string) => artFor(className));
  ipcMain.handle('ship:pick', async (_e, className: string) => {
    const r = await dialog.showOpenDialog(designer!, {
      title: `Picture for ${className}`,
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }],
      properties: ['openFile'],
    });
    if (!r.canceled && r.filePaths[0]) saveSettings({ ...settings, shipImages: { ...settings.shipImages, [className]: r.filePaths[0] } });
    return artFor(className);
  });
  ipcMain.handle('ship:clear', (_e, className: string) => {
    const { [className]: _gone, ...rest } = settings.shipImages;
    saveSettings({ ...settings, shipImages: rest });
    return artFor(className);
  });
  ipcMain.handle('ships:rsi', () => (settings.rsiHolograms ? shipArt.ships().catch(() => []) : []));
  ipcMain.handle('log:get', () => logState());
  ipcMain.handle('log:pick', async () => {
    const r = await dialog.showOpenDialog(designer!, {
      title: 'Where is Star Citizen installed? Pick the LIVE folder', defaultPath: settings.gameFolder, properties: ['openDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const file = findGameLog(r.filePaths[0]);
    saveSettings({ ...settings, gameFolder: file ? path.dirname(file) : r.filePaths[0], watchLog: true });
    watchLog();
    return file ? null : 'There is no Game.log in that folder yet. Pick the LIVE folder inside StarCitizen, or start the game once.';
  });
  ipcMain.handle('wallet:show', async () => {
    if (fs.existsSync(walletFile.file)) shell.showItemInFolder(walletFile.file);
    else await shell.openPath(path.dirname(walletFile.file));
  });
  ipcMain.handle('sync:get', () => sync?.state ?? null);
  ipcMain.handle('sync:run', (_e, c: SyncCommand) => sync?.run(c) ?? SYNC_OFF);
  ipcMain.handle('control:get', () => controlState());
  ipcMain.handle('control:run', (_e, c: ControlCommand) => runCommand(c));
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  settings = loadSettings();
  telemetry = new TelemetryClient(PROTO_DIR);
  telemetry.on('frame', (f: TelemetryFrame) => {
    lastFrame = f;
    trackWallet(f);
    const moved = place.update(f);
    const page = moved && settings.autoPages ? pageFor(settings.layouts, moved) : undefined;
    if (page) showPage(page.id);
    for (const w of [designer, hud]) w?.webContents.send('frame', f);
    for (const ev of f.events?.events ?? []) for (const w of [designer, hud]) w?.webContents.send('game-event', { at: Date.now(), type: ev.type });
  });
  telemetry.on('link', (l: LinkState) => {
    lastLink = l;
    if (l.status !== 'connected') wallet.reset(); // the game may come back with another account or server type
    for (const w of [designer, hud]) w?.webContents.send('link', l);
  });
  registerIpc();
  walletFile = new WalletFile(path.join(FAKE ? fs.mkdtempSync(path.join(app.getPath('temp'), 'stellarsync-demo-')) : app.getPath('userData'), 'wallet-log.csv'));
  if (FAKE) {
    const { startFakeGame } = await import('../mock/fake-game');
    const g = await startFakeGame({ protoDir: PROTO_DIR, port: 0, passphrase: 'demo' });
    const { startFakeLog } = await import('../mock/fake-log');
    const gameFolder = path.dirname(walletFile.file);
    startFakeLog(gameFolder);
    const { FakeSync } = await import('../mock/fake-sync');
    sync = new FakeSync();
    sync.on('change', pushSync);
    realConnection = { host: settings.host, port: settings.port, passphrase: settings.passphrase, actionsEnabled: settings.actionsEnabled, watchLog: settings.watchLog, gameFolder: settings.gameFolder };
    settings = { ...settings, host: '127.0.0.1', port: g.port, passphrase: 'demo', actionsEnabled: true, watchLog: true, gameFolder };
  }
  placeSync();
  watchLog();
  refreshLog();
  connect();
  openDesigner();
  placeHud(); // stays closed while the setup's screen is not connected
  designer!.webContents.on('did-finish-load', () => designer?.webContents.send('link', lastLink));
  try {
    control = await startControlServer({ file: path.join(app.getPath('userData'), CONTROL_FILE), state: controlState, run: runCommand });
  } catch (e) {
    // the HUD works without it; only the Stream Deck plugin needs this
    console.error('Stream Deck control is not available:', (e as Error).message);
  }
  const displaysChanged = () => {
    designer?.webContents.send('settings', settings);
    placeHud();
  };
  screen.on('display-added', displaysChanged);
  screen.on('display-removed', displaysChanged);
  screen.on('display-metrics-changed', displaysChanged);
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => control?.stop());
