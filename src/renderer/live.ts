import { AlertTracker, type AlertLevel } from '../shared/alerts';
import { HOLD_TO_CONFIRM, Traces, actionModel, findView, type BlockModel, type Ctx } from '../shared/blocks';
import fallback from '../shared/actions-fallback.json';
import { effectivePalette } from '../shared/lights';
import type { ActionInfo, HudBridge } from '../shared/bridge';
import type { ControlState } from '../shared/control';
import { logTap, type LogState, type LogUi } from '../shared/gamelog';
import { syncTap, type SyncCommand, type SyncState, type SyncUi } from '../shared/sync';
import type { LinkState, TelemetryFrame } from '../shared/frame';
import { CELL, GAP, PAD, themeFor, type Layout, type Placed } from '../shared/layout';
import type { Settings } from '../shared/settings';
import { renderBlock } from './render';

declare global {
  interface Window { hud: HudBridge }
}

/** Latest telemetry plus everything the blocks need to draw it. Shared by the HUD and the designer preview. */
export class Live {
  frame: TelemetryFrame = {};
  link: LinkState = { status: 'disconnected' };
  events: { at: number; type: string }[] = [];
  settings!: Settings;
  control!: ControlState;
  log: LogState = { status: 'off', entries: [] };
  /** open tab and page of each log block, by uid */
  private logUi = new Map<string, LogUi>();
  sync: SyncState | null = null;
  /** open view of each rank plan block, by uid */
  private syncUi = new Map<string, SyncUi>();
  /** the designer edits this page while the HUD may be on another; unset = the page on the HUD */
  editing: string | null = null;
  private traces = new Traces();
  private art = new Map<string, string | null>();
  private artRequested = new Set<string>();
  private listeners: (() => void)[] = [];
  actions: ActionInfo[] = [];
  /** set while this window has unsaved edits, so an echo of an older save does not undo them */
  holdRemote = false;
  readonly alerts = new AlertTracker();

  async init(): Promise<this> {
    const h = window.hud;
    this.settings = await h.getSettings();
    this.control = await h.getControl();
    h.onLog((l) => { this.log = l; this.changed(); });
    this.log = await h.getLog();
    h.onSync((s) => { this.sync = s; this.changed(); });
    this.sync = await h.getSync();
    h.onControl((c) => { this.control = c; this.changed(); });
    for (const a of fallback as { name: string; hold_to_confirm: boolean }[]) if (a.hold_to_confirm) HOLD_TO_CONFIRM.add(a.name);
    h.onFrame((f) => { this.frame = f; this.alerts.update(f, this.settings.alerts, this.events); this.changed(); });
    h.onLink((l) => { this.link = l; this.changed(); });
    h.onEvent((e) => { this.events.unshift(e); this.events.length = Math.min(this.events.length, 20); this.changed(); });
    h.onSettings((s) => {
      if (this.holdRemote) return;
      const artChanged = JSON.stringify([s.shipImages, s.shipLinks, s.rsiHolograms]) !== JSON.stringify([this.settings.shipImages, this.settings.shipLinks, this.settings.rsiHolograms]);
      this.settings = s;
      if (artChanged) this.resetArt();
      this.changed();
    });
    h.listActions().then((a) => {
      this.actions = a;
      for (const x of a) if (x.hold_to_confirm) HOLD_TO_CONFIRM.add(x.action_name);
    }).catch(() => {});
    return this;
  }

  onChange(cb: () => void): void { this.listeners.push(cb); }
  changed(): void { for (const l of this.listeners) l(); }

  get layout(): Layout {
    const ls = this.settings.layouts;
    return ls.find((l) => l.id === (this.editing ?? this.control.page)) ?? ls.find((l) => l.id === this.control.page) ?? ls[0];
  }

  resetArt(): void {
    this.art.clear();
    this.artRequested.clear();
  }

  /** URL of the ship picture, asking the main process for it the first time. */
  shipImage = (className: string): string | undefined => {
    if (!className) return undefined;
    if (!this.artRequested.has(className)) {
      this.artRequested.add(className);
      window.hud.shipArt(className).then((a) => { this.art.set(className, a.url); this.changed(); }).catch(() => this.art.set(className, null));
    }
    return this.art.get(className) ?? undefined;
  };

  ctx(): Ctx {
    return { link: this.link, now: Date.now(), events: this.events, trace: (k, v) => this.traces.trace(k, v), alerts: this.alerts.view(), pages: this.control, log: this.log, sync: this.sync };
  }

  /** Acknowledge a master cap: it stops flashing but stays lit while the problem lasts. */
  ack(level: AlertLevel): void {
    this.alerts.ack(level);
    this.changed();
  }

  /** A tap on a log block's tab or arrows. False when act is something else. */
  tapLog(uid: string, act: string): boolean {
    const next = logTap(act);
    if (!next) return false;
    this.logUi.set(uid, next);
    this.changed();
    return true;
  }

  /** A tap on a TalonScale Sync block. Returns what to ask that app, if anything; null when act is something else. */
  tapSync(uid: string, act: string): { command?: SyncCommand } | null {
    const tap = syncTap(act);
    if (tap?.ui) { this.syncUi.set(uid, tap.ui); this.changed(); }
    return tap;
  }

  model(item: Placed, ctx = this.ctx()): BlockModel | null {
    const found = findView(item.block, item.view);
    if (!found) return null;
    const m = found.def.action ? actionModel(this.frame, item.opts ?? {}, item.view) : found.view.render(this.frame, { ...ctx, logUi: this.logUi.get(item.uid), syncUi: this.syncUi.get(item.uid) }, item.opts ?? {});
    if (item.opts?.label && !found.def.action) m.label = item.opts.label;
    return m;
  }

  html(item: Placed, layout: Layout, ctx = this.ctx()): string {
    const m = this.model(item, ctx);
    if (!m) return '';
    const lights = effectivePalette(this.settings.lights?.palette, item.opts?.lights);
    return renderBlock(m, themeFor(item, layout), item.w, item.h, { uid: item.uid, shipImage: this.shipImage, now: ctx.now, lights });
  }
}

export const cellLeft = (x: number) => PAD + x * (CELL + GAP);

/** Hold time needed before a dangerous action (eject, self destruct) fires. */
export const CONFIRM_HOLD_MS = 1500;
