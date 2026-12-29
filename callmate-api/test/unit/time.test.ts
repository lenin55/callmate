import { describe, expect, it } from 'vitest';
import { atIst, istDateKey, istDayInitial, istDayStart } from '../../src/lib/time';
import { seedAnchorDay } from '../../prisma/seed';

describe('IST helpers', () => {
  it('finds the IST day start', () => {
    // 2026-11-24 20:00 UTC is 2026-11-25 01:30 IST.
    const d = istDayStart(new Date('2026-11-24T20:00:00Z'));
    expect(d.toISOString()).toBe('2026-11-24T18:30:00.000Z');
    expect(istDateKey(new Date('2026-11-24T20:00:00Z'))).toBe('2026-11-25');
    expect(atIst(d, 15, 5).toISOString()).toBe('2026-11-25T09:35:00.000Z');
    expect(istDayInitial(new Date('2026-11-24T20:00:00Z'))).toBe('W');
  });
  it('anchors the seed on today only after the last "Today" call time', () => {
    const morning = new Date('2026-11-25T03:00:00Z'); // 08:30 IST
    const evening = new Date('2026-11-25T12:00:00Z'); // 17:30 IST
    expect(istDateKey(seedAnchorDay(morning))).toBe('2026-11-24');
    expect(istDateKey(seedAnchorDay(evening))).toBe('2026-11-25');
    expect(istDateKey(seedAnchorDay(morning, 'today'))).toBe('2026-11-25');
  });
});
