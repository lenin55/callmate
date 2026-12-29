import type { OutboundSession } from '../tasks/live-session';
import type { ScreeningRuntime } from '../screening/live-screening';

/** Finished sessions stay addressable this long so a late (re)connect still gets the `ended` event. */
const LINGER_MS = 10 * 60_000;

/** In-memory index of live calls. Phase 1 runs a single API process, so memory is the source of truth. */
export class LiveRegistry {
  readonly outbound = new Map<string, OutboundSession>();
  readonly screenings = new Map<string, ScreeningRuntime>();
  private sweeper: NodeJS.Timeout;
  private endedAt = new Map<string, number>();

  constructor() {
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref();
  }

  private sweep(): void {
    const now = Date.now();
    for (const [id, s] of [...this.outbound, ...this.screenings] as [string, OutboundSession | ScreeningRuntime][]) {
      if (!s.isEnded) continue;
      const t = this.endedAt.get(id) ?? now;
      this.endedAt.set(id, t);
      if (now - t > LINGER_MS) { this.outbound.delete(id); this.screenings.delete(id); this.endedAt.delete(id); }
    }
  }

  /** Stop every live call of a user without persisting (account or call-data deletion, suspension). */
  abortUser(userId: string): void {
    for (const map of [this.outbound, this.screenings] as Map<string, OutboundSession | ScreeningRuntime>[]) {
      for (const [id, s] of map) if (s.userId === userId) { s.abort(); map.delete(id); }
    }
  }

  shutdown(): void {
    clearInterval(this.sweeper);
    for (const s of this.outbound.values()) s.abort();
    for (const s of this.screenings.values()) s.abort();
    this.outbound.clear();
    this.screenings.clear();
  }
}
