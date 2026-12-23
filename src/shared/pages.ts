import type { TelemetryFrame } from './frame';
import type { Layout } from './layout';

/** Where the player is, for pages that open by themselves. */
export type PageContext = 'ship' | 'foot';

/**
 * In a ship or on foot, or null when the game does not say (menus, loading, disconnected).
 * The game sends vehicle data only to whoever controls the vehicle, so crew seats and turrets are told apart by
 * the crew role. A plain chair is neither: the page stays as it is.
 */
export function contextOf(f: TelemetryFrame): PageContext | null {
  if (f.vehicle?.state) return 'ship';
  const s = f.actor?.state;
  if (!s) return null;
  if (s.locomotion === 'ACTOR_LOCOMOTION_STATE_SEATED') return s.crew_role && s.crew_role !== 'ACTOR_CREW_ROLE_UNSPECIFIED' ? 'ship' : null;
  if (s.locomotion === 'ACTOR_LOCOMOTION_STATE_ON_FOOT' || s.locomotion === 'ACTOR_LOCOMOTION_STATE_EVA') return 'foot';
  return null;
}

/** How long the player must have been in the new place before the page changes, so a flicker in the data does not flip it. */
export const SETTLE_MS = 600;

/** Watches telemetry and reports each move between ship and on foot once. */
export class ContextTracker {
  current: PageContext | null = null;
  private pending: PageContext | null = null;
  private since = 0;

  /** Returns the new context when the player has just boarded or left a ship, else null. */
  update(f: TelemetryFrame, now = Date.now()): PageContext | null {
    const c = contextOf(f);
    if (!c || c === this.current) { this.pending = null; return null; }
    if (c !== this.pending) { this.pending = c; this.since = now; }
    if (now - this.since < SETTLE_MS) return null;
    this.pending = null;
    this.current = c;
    return c;
  }
}

/** The page that opens by itself in this context, if the player picked one. */
export const pageFor = (layouts: Layout[], c: PageContext | null): Layout | undefined => (c ? layouts.find((l) => l.auto === c) : undefined);

/** The page n steps on from the active one, wrapping round at the ends. */
export function stepPage(layouts: Layout[], active: string, n: number): Layout | undefined {
  if (!layouts.length) return undefined;
  const i = Math.max(0, layouts.findIndex((l) => l.id === active));
  return layouts[(((i + n) % layouts.length) + layouts.length) % layouts.length];
}
