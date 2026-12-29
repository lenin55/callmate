/** Minimal fan-out of events to the sockets currently listening. */
export class EventHub<E> {
  private subs = new Set<(e: E) => void>();

  subscribe(fn: (e: E) => void): () => void {
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  }

  publish(e: E): void {
    for (const fn of this.subs) fn(e);
  }

  get size(): number { return this.subs.size; }
}

/** Per-key hubs (e.g. one per user for the `/v1/events` channel). */
export class KeyedHub<E> {
  private hubs = new Map<string, EventHub<E>>();

  subscribe(key: string, fn: (e: E) => void): () => void {
    let hub = this.hubs.get(key);
    if (!hub) { hub = new EventHub<E>(); this.hubs.set(key, hub); }
    const off = hub.subscribe(fn);
    return () => { off(); if (hub.size === 0) this.hubs.delete(key); };
  }

  publish(key: string, e: E): void {
    this.hubs.get(key)?.publish(e);
  }
}
