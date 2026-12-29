import { randomUUID } from 'node:crypto';
import { Timeline } from '../../lib/timeline';
import type { TelephonyEvent, TelephonyProvider, TelephonySession } from '../types';

/** Prototype: the live screen shows "Ringing…" for 2.3 s before the other side picks up. */
export const MOCK_RING_MS = 2300;

class MockLeg implements TelephonySession {
  readonly id = randomUUID();
  private listeners: ((e: TelephonyEvent) => void)[] = [];
  private ended = false;
  readonly timeline: Timeline;

  constructor(speed: number) { this.timeline = new Timeline(speed); }

  onEvent(listener: (e: TelephonyEvent) => void): void { this.listeners.push(listener); }

  emit(e: TelephonyEvent): void {
    if (this.ended) return;
    if (e.type === 'ended') { this.ended = true; this.timeline.clear(); }
    for (const l of this.listeners) l(e);
  }
}

/** Fake phone network: every dial rings for `MOCK_RING_MS` and is then answered. */
export class MockTelephony implements TelephonyProvider {
  readonly name = 'mock';
  private legs = new Map<string, MockLeg>();

  constructor(private readonly speed: number) {}

  async dial(_req: { to: string; taskId: string }): Promise<TelephonySession> {
    const leg = new MockLeg(this.speed);
    this.legs.set(leg.id, leg);
    leg.timeline.after(0, () => leg.emit({ type: 'ringing' }));
    leg.timeline.after(MOCK_RING_MS, () => leg.emit({ type: 'connected' }));
    return leg;
  }

  async hangup(sessionId: string): Promise<void> {
    this.legs.get(sessionId)?.emit({ type: 'ended', reason: 'hangup' });
    this.legs.delete(sessionId);
  }

  async bridgeUser(_sessionId: string): Promise<void> {
    // Nothing to bridge in the mock: the user "hears" the call through the live transcript.
  }
}
