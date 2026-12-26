import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, Menu, app, dialog, ipcMain, screen, shell } from 'electron';
import type { DisplayInfo, ShipArt } from '../shared/bridge';
import type { LinkState, TelemetryFrame } from '../shared/frame';
import { CONTROL_FILE, type ControlCommand, type ControlState } from '../shared/control';
import { gridFor, starterLayouts, upgradeLayout } from '../shared/layout';
import { ContextTracker, pageFor, stepPage } from '../shared/pages';
import { WalletWatch, mergeEntries, type LogEntry, type LogState } from '../shared/gamelog';
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings';
import fallbackActions from '../shared/actions-fallback.json';
import { startControlServer, type ControlServer } from './control';
import { GameLogWatcher, defaultGameFolder, findGameLog } from './gamelog';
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
  const s: Settings = { ...DEFAULT_SETTINGS, gameFolder: defaultGameFolder(), layouts: [], activeLayout: '', ...saved };
  if (s.layouts.map(upgradeLayout).some(Boolean)) {
    // an older version cannot read the finer grid, so keep what it had
    try { fs.copyFileSync(settingsFile, path.join(app.getPath('userData'), 'settings-before-0.4.json')); } catch { /* the pages still work */ }
    fs.writeFileSync(settingsFile, JSON.stringify(s, null, 2));
  }
  if (!s.layouts.length) {
    const d = hudDisplay(s);
    const g = gridFor(d.width, d.height);
    s.layouts = starterLayouts(g.cols, g.rows);
  }
  if (!s.layouts.some((l) => l.id === s.activeLayout)) s.activeLayout = s.layouts[0].id;
  return s;
}

function saveSettings(next: Settings): void {
  settings = next;
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(realConnection ? { ...settings, ...realConnection } : settings, null, 2));
  for (const w of [designer, hud]) w?.webContents.send('settings', settings);
  pushControl();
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

/** The display the HUD goes on: the chosen one, else the first that is not the primary, else the primary. */
function hudDisplay(s: Settings): Electron.Display & { width: number; height: number } {
  const all = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  const d = all.find((x) => x.id === s.hudDisplayId) ?? all.find((x) => x.id !== primary.id) ?? primary;
  return Object.assign(d, { width: d.size.width * d.scaleFactor, height: d.size.height * d.scaleFactor });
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
  const b = hudDisplay(settings).bounds;
  const w = new BrowserWindow({
    title: 'StellarSync HUD',
    x: b.x, y: b.y, width: b.width, height: b.height,
    show: false,
    // Windows would otherwise make the HUD the active window on every touch, and the game would lose the keyboard and mouse.
    // Do not add backgroundThrottling: false to this window: together they stop touches after hide and show (electron#56379).
    // Windows only: on Linux this takes the window away from the window manager and can break full screen.
    ...(process.platform === 'win32' ? { focusable: false } : {}),
    frame: settings.hudWindowed,
    fullscreen: !settings.hudWindowed,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: webPrefs('hud'),
  });
  hud = w;
  if (settings.hudWindowed) w.setBounds({ x: b.x + 40, y: b.y + 40, width: Math.round(b.width * 0.6), height: Math.round(b.height * 0.6) });
  load(w, 'hud');
  w.webContents.on('did-finish-load', () => w.webContents.send('link', lastLink));
  w.on('show', pushControl);
  w.on('hide', pushControl);
  w.on('minimize', pushControl);
  w.on('restore', pushControl);
  w.on('closed', () => {
    if (hud === w) hud = null;
    pushControl();
  });
  w.showInactive();
}

function connect(): void {
  telemetry.start({ host: settings.host, port: settings.port, passphrase: settings.passphrase });
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:save', (_e, next: Settings) => {
    const prev = settings;
    // the designer may hold an older page or auto setting than a Stream Deck press just chose, so keep ours
    const activeLayout = next.layouts.some((l) => l.id === prev.activeLayout) ? prev.activeLayout : next.layouts[0].id;
    saveSettings({ ...next, activeLayout, autoPages: prev.autoPages });
    if (prev.host !== next.host || prev.port !== next.port || prev.passphrase !== next.passphrase) connect();
    if (prev.watchLog !== next.watchLog || prev.gameFolder !== next.gameFolder) watchLog();
    if (hud && (prev.hudDisplayId !== next.hudDisplayId || prev.hudWindowed !== next.hudWindowed)) {
      const show = hudVisible();
      const old = hud;
      hud = null;
      if (show) openHud();
      old.destroy();
      pushControl();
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
    realConnection = { host: settings.host, port: settings.port, passphrase: settings.passphrase, actionsEnabled: settings.actionsEnabled, watchLog: settings.watchLog, gameFolder: settings.gameFolder };
    settings = { ...settings, host: '127.0.0.1', port: g.port, passphrase: 'demo', actionsEnabled: true, watchLog: true, gameFolder };
  }
  watchLog();
  refreshLog();
  connect();
  openDesigner();
  openHud();
  designer!.webContents.on('did-finish-load', () => designer?.webContents.send('link', lastLink));
  try {
    control = await startControlServer({ file: path.join(app.getPath('userData'), CONTROL_FILE), state: controlState, run: runCommand });
  } catch (e) {
    // the HUD works without it; only the Stream Deck plugin needs this
    console.error('Stream Deck control is not available:', (e as Error).message);
  }
  screen.on('display-added', () => designer?.webContents.send('settings', settings));
  screen.on('display-removed', () => designer?.webContents.send('settings', settings));
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => control?.stop());
