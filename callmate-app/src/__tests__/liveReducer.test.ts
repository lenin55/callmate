import { initialLive, liveReducer, type LiveLine } from '@/lib/live';

describe('live event reducer', () => {
  it('streams a line word by word and finishes it with its translation', () => {
    let s = liveReducer(initialLive, { type: 'line.start', lineId: 'l1', who: 'cm', name: 'Kavya' });
    s = liveReducer(s, { type: 'line.delta', lineId: 'l1', text: 'வணக்கம்,' });
    s = liveReducer(s, { type: 'line.delta', lineId: 'l1', text: 'நான்' });
    const mid = s.items[0] as LiveLine;
    expect(mid.parts.join('')).toBe('வணக்கம், நான்');
    expect(mid.done).toBe(false);
    s = liveReducer(s, { type: 'line.end', lineId: 'l1', text: 'வணக்கம், நான்', tr: 'Hello, I am' });
    expect(s.items[0]).toMatchObject({ done: true, tr: 'Hello, I am' });
  });

  it('rebuilds from a snapshot and tracks goals, wrap-up and end', () => {
    let s = liveReducer(initialLive, {
      type: 'snapshot', status: 'IN_PROGRESS', elapsedSec: 12, listening: true, tookOver: false,
      lines: [{ who: 'cm', text: 'Hi' }, { who: 'sys', text: 'Connected' }],
      goals: [{ index: 0, label: 'Dolo 650 in stock?', state: 'pending' }],
    });
    expect(s.items.map(i => i.kind)).toEqual(['line', 'sys']);
    s = liveReducer(s, { type: 'goal', index: 0, state: 'done', result: '2 strips in stock' });
    expect(s.goals[0]).toMatchObject({ state: 'done', result: '2 strips in stock' });
    s = liveReducer(s, { type: 'wrapup', label: 'Writing your summary' });
    s = liveReducer(s, { type: 'ended', reason: 'done', callId: 'c9', next: 'home' });
    expect(s.wrapup).toBe('Writing your summary');
    expect(s.ended?.callId).toBe('c9');
  });

  it('knows a real call, which is text only, from a simulated one', () => {
    const snap = { type: 'snapshot', status: 'IN_PROGRESS', elapsedSec: 0, listening: true, tookOver: false, lines: [], goals: [] } as const;
    expect(liveReducer(initialLive, { ...snap, lines: [], goals: [], realCall: true }).realCall).toBe(true);
    expect(liveReducer(initialLive, { ...snap, lines: [], goals: [] }).realCall).toBe(false);
  });

  it('tracks active language from snapshot, language and intent events', () => {
    let s = liveReducer(initialLive, {
      type: 'snapshot', status: 'IN_PROGRESS', elapsedSec: 0, listening: true, tookOver: false, lines: [], goals: [], language: 'ta',
    });
    expect(s.language).toBe('ta');
    s = liveReducer(s, { type: 'language', language: 'hi' });
    expect(s.language).toBe('hi');
  });
});
