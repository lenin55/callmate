import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANG_IDS, renderOpening } from '@callmate/shared';
import { SarvamGeminiCallAgent } from '../../src/providers/live/agent';
import type { OutboundSessionView, Persona } from '../../src/providers/types';

const persona: Persona = { assistant: 'Diya', userName: 'Lenin', nativeRefs: null };

describe('SarvamGeminiCallAgent when every model fails', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(LANG_IDS.filter(l => l !== 'en'))('%s: keeps talking in the call language, with an English translation', async language => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const agent = new SarvamGeminiCallAgent({ sarvamApiKey: 'test', geminiApiKey: 'test' });
    const view = (results: string[]): OutboundSessionView => ({
      task: {
        goal: 'Ask the price', plan: ['The price?'], language, persona, contact: { name: 'Shop', phone: '+914424913307', language },
        opening: renderOpening({ lang: language, assistant: 'Diya', displayName: 'Lenin' }),
      },
      results, lines: [], connected: true, tookOver: false, ending: 'done',
    });
    const ask = await agent.nextLiveTurn(view([]), 'hello');
    expect(ask).toMatchObject({ replyTranslation: 'Lenin asked me to check: The price?', askingGoalIndex: 0, done: false });
    expect(ask.replyText).toMatch(/[\u0900-\u0D7F]/);
    const done = await agent.nextLiveTurn(view(['100']), 'ok');
    expect(done).toMatchObject({ replyTranslation: "Thank you so much for your time. I'll let Lenin know. Goodbye!", done: true });
    expect(done.replyText).toMatch(/[\u0900-\u0D7F]/);
  });
});
