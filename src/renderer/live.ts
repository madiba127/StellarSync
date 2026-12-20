import { Traces, actionModel, findView, type BlockModel, type Ctx } from '../shared/blocks';
import type { ActionInfo, HudBridge } from '../shared/bridge';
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
  private traces = new Traces();
  private art = new Map<string, string | null>();
  private artRequested = new Set<string>();
  private listeners: (() => void)[] = [];
  actions: ActionInfo[] = [];
  /** set while this window has unsaved edits, so an echo of an older save does not undo them */
  holdRemote = false;

  async init(): Promise<this> {
    const h = window.hud;
    this.settings = await h.getSettings();
    h.onFrame((f) => { this.frame = f; this.changed(); });
    h.onLink((l) => { this.link = l; this.changed(); });
    h.onEvent((e) => { this.events.unshift(e); this.events.length = Math.min(this.events.length, 20); this.changed(); });
    h.onSettings((s) => {
      if (this.holdRemote) return;
      const artChanged = JSON.stringify([s.shipImages, s.shipLinks, s.rsiHolograms]) !== JSON.stringify([this.settings.shipImages, this.settings.shipLinks, this.settings.rsiHolograms]);
      this.settings = s;
      if (artChanged) this.resetArt();
      this.changed();
    });
    h.listActions().then((a) => { this.actions = a; }).catch(() => {});
    return this;
  }

  onChange(cb: () => void): void { this.listeners.push(cb); }
  changed(): void { for (const l of this.listeners) l(); }

  get layout(): Layout {
    return this.settings.layouts.find((l) => l.id === this.settings.activeLayout) ?? this.settings.layouts[0];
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
    return { link: this.link, now: Date.now(), events: this.events, trace: (k, v) => this.traces.trace(k, v) };
  }

  model(item: Placed, ctx = this.ctx()): BlockModel | null {
    const found = findView(item.block, item.view);
    if (!found) return null;
    const m = found.def.action ? actionModel(this.frame, item.opts ?? {}) : found.view.render(this.frame, ctx, item.opts ?? {});
    if (item.opts?.label && !found.def.action) m.label = item.opts.label;
    return m;
  }

  html(item: Placed, layout: Layout, ctx = this.ctx()): string {
    const m = this.model(item, ctx);
    if (!m) return '';
    return renderBlock(m, themeFor(item, layout), item.w, item.h, { uid: item.uid, shipImage: this.shipImage, now: ctx.now });
  }
}

export const cellLeft = (x: number) => PAD + x * (CELL + GAP);

/** Hold time needed before a dangerous action (eject, self destruct) fires. */
export const CONFIRM_HOLD_MS = 1500;
