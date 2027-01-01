import { EventEmitter } from 'node:events';
import type { SyncSource } from '../main/synclink';
import type { SyncCommand, SyncPlan, SyncState } from '../shared/sync';

const RANKS = {
  merc: [['Applicant', 0], ['Jr. Contractor', 650], ['Contractor', 1550], ['Sr. Contractor', 2600], ['Head Contractor', 5050]] as [string, number][],
  eckhart: [['Applicant', 0], ['Jr. Contractor', 350], ['Contractor', 750]] as [string, number][],
};
const PLANS = [
  { id: 1, factionId: 1, faction: 'Mercenary Guild', to: 'Sr. Contractor', goal: 2600, ranks: RANKS.merc, missions: [
    ['demo-1', 'Missing: [target name]', 'Hockrow Agency', 100, 5], ['demo-2', 'Put a Stop to [target name]', 'Eckhart Security', 150, 20], ['demo-3', 'End Hostile Takeover', 'Eckhart Security', 100, 18]] },
  { id: 2, factionId: 2, faction: 'Eckhart Security', to: 'Contractor', goal: 750, ranks: RANKS.eckhart, missions: [['demo-4', 'Settle a Score', 'Eckhart Security', 100, 7]] },
] as const;

/** A stand-in for TalonScale Sync in the demo: the blocks work, and nothing is recorded or sent. */
export class FakeSync extends EventEmitter implements SyncSource {
  private rep: Record<number, number> = { 1: 1100, 2: 675 };
  private active = 1;
  private added: { rep: Record<number, number>; last: SyncState['last'] }[] = [];
  private last: SyncState['last'] = { text: 'Put a Stop to [target name]', note: 'Mission finished', at: Date.now() - 300_000 };
  state: SyncState = this.build();

  private view(p: (typeof PLANS)[number]): SyncPlan {
    const rep = this.rep[p.factionId], ranks = p.ranks.map(([name, min]) => ({ name, min, reached: min <= rep }));
    const to = Math.min(p.goal, ranks.find((r) => !r.reached)?.min ?? p.goal);
    const round = p.missions.reduce((n, m) => n + m[3], 0);
    return {
      id: p.id, factionId: p.factionId, faction: p.faction, title: `${p.faction}: ${p.to}`, now: ranks.filter((r) => r.reached).at(-1)!.name, rep, goal: p.goal, done: rep >= p.goal, ranks,
      missions: rep >= p.goal ? [] : p.missions.map(([ref, title, giver, n, min]) => ({ ref, title, sub: `${giver} · +${n} rep · ${min} min`, left: Math.max(1, Math.round((to - rep) / round)) })),
    };
  }
  private build(): SyncState {
    const plans = PLANS.map((p) => this.view(p));
    return {
      status: 'recording', missions: 5 + this.added.length, blueprints: 3, unsent: 6 + this.added.length, picks: 2, last: this.last, canAdd: true, canUndo: this.added.length > 0,
      plan: plans.find((p) => p.id === this.active)!, plans: plans.map(({ id, title, now, rep, goal }) => ({ id, title, now, rep, goal })),
    };
  }

  async run(c: SyncCommand): Promise<string | null> {
    if (c.type === 'review') return 'In the demo there is nothing to review.';
    if (c.type === 'plan') this.active = c.id;
    else if (c.type === 'undo') { const was = this.added.pop(); if (!was) return 'There is nothing to undo.'; this.rep = was.rep; this.last = was.last; }
    else {
      const was = { rep: this.rep, last: this.last };
      if (c.type === 'rank') { this.rep = { ...this.rep, [c.faction]: Math.max(this.rep[c.faction], c.rep) }; this.last = { text: 'A rank you already had', note: 'Rank marked', at: Date.now() }; }
      else {
        const p = PLANS.find((x) => x.missions.some((m) => m[0] === c.ref)), m = p?.missions.find((x) => x[0] === c.ref);
        if (!p || !m) return "The site doesn't have that mission.";
        this.rep = { ...this.rep, [p.factionId]: this.rep[p.factionId] + m[3] };
        this.last = { text: m[1], note: '+1 run', at: Date.now() };
      }
      this.added.push(was);
    }
    this.state = this.build();
    this.emit('change');
    return null;
  }
  stop(): void { /* nothing is open */ }
}
