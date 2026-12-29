/**
 * Timers for one call, scaled by MOCK_SPEED so tests can replay the prototype's timing near-instantly.
 * `clear()` cancels everything still pending; callbacks never fire after it.
 */
export class Timeline {
  private handles = new Set<NodeJS.Timeout>();
  private cleared = false;

  constructor(private readonly speed: number) {}

  /** Scaled delay in ms (exposed for runtimes that compute their own durations). */
  scale(ms: number): number {
    return Math.max(0, Math.round(ms * this.speed));
  }

  after(ms: number, fn: () => void): void {
    if (this.cleared) return;
    const h = setTimeout(() => { this.handles.delete(h); if (!this.cleared) fn(); }, this.scale(ms));
    this.handles.add(h);
  }

  every(ms: number, fn: () => void): void {
    if (this.cleared) return;
    const h = setInterval(() => { if (!this.cleared) fn(); }, Math.max(1, this.scale(ms)));
    this.handles.add(h);
  }

  /** Resolves after `ms` (scaled); never resolves once cleared. */
  wait(ms: number): Promise<void> {
    return new Promise(resolve => this.after(ms, resolve));
  }

  clear(): void {
    this.cleared = true;
    for (const h of this.handles) { clearTimeout(h); clearInterval(h); }
    this.handles.clear();
  }
}
