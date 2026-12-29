import { describe, expect, it } from 'vitest';
import { LANG_IDS, renderOpening, type LangId } from '@callmate/shared';
import { MockCallAgent } from '../../src/providers/mock/agent';
import { PRESETS, tamilLocative, tamilName } from '../../src/providers/mock/presets';
import type { OutboundSessionView, OutboundTask, Persona } from '../../src/providers/types';

const agent = new MockCallAgent();
const lenin: Persona = { assistant: 'Diya', userName: 'Lenin', nativeRefs: { ta: 'லெனின் அவர்களின்' } };
const ganesh = { name: 'Ganesh Medicals', phone: '+914424913307', language: 'ta' as const };
const GANESH_GOAL = 'Ask if Dolo 650 is in stock, whether they can deliver to Anna Nagar before 7 PM, and the price.';

function task(over: Partial<OutboundTask> = {}): OutboundTask {
  const language = over.language ?? 'ta';
  const persona = over.persona ?? lenin;
  return {
    goal: GANESH_GOAL, plan: agent.plan({ goal: over.goal ?? GANESH_GOAL, contact: ganesh, language, persona }), language, contact: ganesh,
    opening: renderOpening({ lang: language, assistant: persona.assistant, displayName: persona.userName, nativeRefs: persona.nativeRefs }), persona, ...over,
  };
}
const view = (t: OutboundTask, over: Partial<OutboundSessionView> = {}): OutboundSessionView =>
  ({ task: t, results: [], lines: [], connected: true, tookOver: false, ending: 'done', ...over });

describe('MockCallAgent plans', () => {
  it('returns the prototype plan for an exact preset match', () => {
    expect(agent.plan({ goal: GANESH_GOAL, contact: ganesh, language: 'ta', persona: lenin })).toEqual(['Dolo 650 in stock?', 'Delivery before 7 PM?', 'Price and payment']);
    expect(agent.plan({ goal: GANESH_GOAL, contact: ganesh, persona: lenin })).toEqual(['Dolo 650 in stock?', 'Delivery before 7 PM?', 'Price and payment']);
  });
  it('falls back to derivePlan when goal, contact or language differ', () => {
    expect(agent.plan({ goal: GANESH_GOAL, contact: ganesh, language: 'en', persona: lenin })).toEqual(['Ask if Dolo 650 is in stock', 'Whether they can deliver to Anna Nagar before 7 PM', 'The price']);
    expect(agent.plan({ goal: 'Ask if they deliver on Sundays and what the charge is', contact: ganesh, persona: lenin })).toEqual(['Ask if they deliver on Sundays', 'What the charge is']);
    expect(agent.plan({ goal: GANESH_GOAL, persona: lenin })).toHaveLength(3);
  });
  it("uses the user's name in the Spice Route preset", () => {
    const asha: Persona = { assistant: 'Meera', userName: 'Asha', nativeRefs: null };
    const spice = { name: 'Spice Route Kitchen', phone: PRESETS.spice.number, language: 'en' as const };
    const goal = PRESETS.spice.goal(asha);
    expect(goal).toContain('under Asha');
    expect(agent.plan({ goal, contact: spice, language: 'en', persona: asha })).toEqual(['Saturday, 8 PM', 'Table for 4 under Asha', 'Up to 9 PM is fine']);
  });
});

describe('MockCallAgent scripts', () => {
  it('replays the Ganesh preset verbatim, opening first, Lenin in Tamil script', () => {
    const t = task();
    const s = agent.outboundScript(t);
    expect(s).toHaveLength(7);
    expect(s[0]).toEqual({ who: 'cm', text: t.opening.text, tr: t.opening.tr });
    expect(s[2]).toMatchObject({ ask: 0, text: 'டோலோ 650 ஸ்டாக் இருக்காங்க?' });
    expect(s[5].goals).toEqual([[1, 'By 6:30 PM'], [2, '₹62, cash on delivery']]);
    expect(s[6].text).toBe('ஓகேங்க, ரொம்ப தேங்க்ஸ்! நான் லெனின்கிட்ட சொல்லிடுறேன்.');
  });
  it('builds the prototype generic script for anything else', () => {
    const t = task({ goal: 'Ask if they open on Sunday and the price', language: 'en', plan: ['Ask if they open on Sunday', 'The price'] });
    const s = agent.outboundScript(t);
    expect(s.map(l => l.text)).toEqual([
      t.opening.text, 'Yes, go ahead.',
      'Lenin asked me to check: ask if they open on Sunday?', 'Sure, that works.',
      'Lenin asked me to check: the price?', 'Yes, we can do that.',
      "Thank you! I'll let Lenin know.",
    ]);
    expect(s[3].goals).toEqual([[0, 'Agreed']]);
  });
  it('derives Tamil name forms', () => {
    expect(tamilName(lenin)).toBe('லெனின்');
    expect(tamilLocative('லெனின்')).toBe('லெனின்கிட்ட');
    expect(tamilName({ ...lenin, nativeRefs: null })).toBe('Lenin');
  });
});

describe('MockCallAgent summaries', () => {
  it('uses the preset summary and follow-ups when the call ran to the end', () => {
    const out = agent.summarise({ kind: 'outbound', view: view(task(), { results: ['2 strips in stock', 'By 6:30 PM', '₹62, cash on delivery'] }) });
    expect(out.summary).toBe('Dolo 650 in stock. Delivery by 6:30 PM, ₹62 cash on delivery.');
    expect(out.followUps).toEqual(['Remind me at 6:15 PM', 'Keep ₹62 ready for cash on delivery']);
    expect(out.points[0]).toEqual({ label: 'Dolo 650 in stock?', value: '2 strips in stock' });
  });
  it('describes early endings like the prototype', () => {
    const t = task();
    expect(agent.summarise({ kind: 'outbound', view: view(t, { ending: 'user', results: ['2 strips in stock'] }) }).summary).toBe('Call ended early. 2 strips in stock.');
    expect(agent.summarise({ kind: 'outbound', view: view(t, { ending: 'user', tookOver: true }) }).summary).toBe('You took over the call. Nothing answered before that.');
    const cancelled = agent.summarise({ kind: 'outbound', view: view(t, { ending: 'cancelled', connected: false }) });
    expect(cancelled.summary).toBe('Call cancelled before anyone answered.');
    expect(cancelled.points.every(p => p.value === 'Not answered')).toBe(true);
    expect(cancelled.followUps).toEqual([]);
  });
  it('flags an opt-out when the other side asks not to be called again', () => {
    const lines = [{ who: 'them' as const, text: "Please don't call again." }];
    expect(agent.summarise({ kind: 'outbound', view: view(task(), { lines }) }).optOut).toBe(true);
  });
  it('works an instruction into the call, or wraps up', () => {
    const v = view(task());
    const en = view(task({ language: 'en' }));
    expect(agent.respondToInstruction(en, 'Also ask the price').lines[0].text).toBe('One more thing Lenin asked me: also ask the price?');
    expect(agent.respondToInstruction(v, 'Also ask the price').lines[0]).toMatchObject({ text: 'ஆ, Lenin இன்னொண்ணு கேட்க சொன்னாங்க, also ask the price?', tr: 'One more thing Lenin asked me: also ask the price?' });
    expect(agent.respondToInstruction(v, 'Wrap up politely').replaceRest).toBe(true);
    expect(agent.takeoverLine(lenin).text).toBe('One moment, connecting you to Lenin.');
  });
});

describe('MockCallAgent screening', () => {
  const opening = renderOpening({ lang: 'en', assistant: 'Diya', displayName: 'Lenin' });
  const ctx = { persona: lenin, opening, registry: { category: 'credit_card', label: 'Credit card sales', reports: 1206 } };
  it('screens the courier and offers the prototype replies', () => {
    const s = agent.screeningScript('unknown', ctx);
    expect(s.caller.numberDisplay).toBe('+91 98401 23456');
    expect(s.lines[0].text).toBe(`${opening.text} May I know who's calling and why?`);
    expect(s.intent?.replies.map(r => r.key)).toEqual(['security', 'come', 'later']);
    const view = { kind: 'unknown' as const, script: s, context: ctx, lines: [] };
    expect(agent.replyLines(view, { key: 'come' }).lines[0].text).toBe('Ravi, Lenin says he’ll come down in five minutes. Thank you!');
    expect(agent.replyLines(view, { text: 'Ring the bell twice' })).toMatchObject({ label: 'Ring the bell twice', lines: [{ text: 'Ravi, Lenin says: Ring the bell twice. Thank you!' }, { text: 'Okay, got it.' }] });
  });
  it('brushes off the flagged spam caller', () => {
    const s = agent.screeningScript('spam', ctx);
    expect(s.tags[0].text).toBe('1,206 people reported this');
    expect(s.caller).toMatchObject({ numberDisplay: '+91 124 6630 229', location: 'Gurugram', label: 'Credit card sales' });
    const out = agent.summarise({ kind: 'screening', view: { kind: 'spam', script: s, context: ctx, lines: [] }, ending: { how: 'spam_blocked' } });
    expect(out).toEqual({ summary: 'Credit card sales call. Blocked and reported.', points: [{ label: 'Category', value: 'Credit card sales' }, { label: 'Reports', value: '1,206 people' }], followUps: [] });
  });
});

describe('MockCallAgent solopreneur capabilities', () => {
  it('detects callback requests in transcripts without false positives on delivery times', () => {
    const detected = agent.detectCallbacks({
      lines: [{ who: 'them', text: 'Please call me back at 5 PM regarding the invoice.' }],
      summary: 'Asked for callback at 5 PM.',
      callerName: 'Rohan Mehta',
      callerPhone: '+919820445511',
      language: 'en',
      now: new Date('2026-11-29T06:00:00.000Z'), // 11:30 AM IST
    });
    expect(detected).toHaveLength(1);
    expect(detected[0].targetName).toBe('Rohan Mehta');
    expect(detected[0].scheduledForIso).toBe('2026-11-29T11:30:00.000Z'); // 5:00 PM IST

    const noFalsePositive = agent.detectCallbacks({
      lines: [{ who: 'them', text: 'We can deliver the tablets by 6:30 PM for ₹62.' }],
      summary: 'Delivery by 6:30 PM.',
      callerName: 'Ganesh Medicals',
      callerPhone: '+914424913307',
      language: 'en',
    });
    expect(noFalsePositive).toHaveLength(0);
  });

  it('extracts concise contact memory suggestions and deduplicates against existing facts', () => {
    const mems = agent.extractMemories({
      lines: [{ who: 'them', text: 'We accept UPI and need GST invoice for ₹28,000 retainer.' }],
      summary: 'Retainer confirmed.',
      points: [{ label: 'Invoice', value: '#NC-104' }, { label: 'Mode', value: 'UPI' }],
      contactName: 'Neha Kapoor',
      existingFacts: ['Invoice: #NC-104 · Mode: UPI'],
    });
    expect(mems.length).toBeGreaterThanOrEqual(1);
    expect(mems.some(m => m.includes('UPI') || m.includes('GST'))).toBe(true);
  });

  it('generates a starter business profile draft tailored to category and city', () => {
    const draft = agent.generateBusinessBrief({
      businessName: 'Nila Studio',
      category: 'Design Consultancy',
      city: 'Chennai',
      targetCustomers: 'D2C founders',
      vibe: 'Warm and crisp',
    });
    expect(draft.profile.businessName).toBe('Nila Studio');
    expect(draft.profile.city).toBe('Chennai');
    expect(draft.items.length).toBeGreaterThanOrEqual(4);
  });
});

describe('MockCallAgent fixed lines follow the call language', () => {
  const SCRIPT: Record<Exclude<LangId, 'en'>, RegExp> = {
    ta: /[\u0B80-\u0BFF]/, hi: /[\u0900-\u097F]/, te: /[\u0C00-\u0C7F]/, ml: /[\u0D00-\u0D7F]/,
    kn: /[\u0C80-\u0CFF]/, bn: /[\u0980-\u09FF]/, mr: /[\u0900-\u097F]/,
  };
  const brief = { businessName: 'Nila Studio', category: 'Design', city: 'Chennai', workingHours: '10-6', items: [{ type: 'SERVICE', title: 'Logo', content: 'Two rounds' }] };
  const others = LANG_IDS.filter((l): l is Exclude<LangId, 'en'> => l !== 'en');

  it.each(others)('%s: no English-only line on outbound or screened calls, and every line is translated', async lang => {
    const t = task({ language: lang, goal: 'Ask the price', plan: ['The price', 'Delivery time'] });
    const v = view(t, { results: [] });
    const opening = t.opening;
    const base = { persona: lenin, opening, language: lang, registry: null };
    const contact = { name: 'Priya', phone: '+919962045871', tag: 'Work', language: lang };
    const contexts = [
      base,
      { ...base, callerContact: contact },
      { ...base, businessBrief: brief },
      { ...base, availability: { mode: 'DRIVING', note: 'back by 6' } },
      { ...base, callerContact: contact, availability: { mode: 'IN_MEETING', isVipBypass: true } },
    ].map(c => c as unknown as Parameters<typeof agent.screeningScript>[1]);
    const screened = contexts.flatMap(context => {
      const script = agent.screeningScript('unknown', context);
      const sv = { kind: 'unknown' as const, script, context, lines: [] };
      return [
        ...script.lines,
        ...['security', 'come', 'later', 'brief', 'cb_5pm'].flatMap(key => agent.replyLines(sv, { key }).lines),
        ...agent.screeningAction(sv, 'decline'), ...agent.screeningAction(sv, 'block'),
      ];
    });
    const lines = [
      ...agent.outboundScript(t), ...screened, ...agent.screeningScript('spam', contexts[0]).lines,
      ...agent.respondToInstruction(v, 'Also ask the size').lines, ...agent.respondToInstruction(v, 'wrap up').lines, agent.takeoverLine(lenin, lang),
    ];
    for (const l of lines) {
      expect(l.text).toMatch(SCRIPT[lang]);
      expect(l.tr, l.text).toBeTruthy();
      expect(l.tr).not.toMatch(SCRIPT[lang]);
    }
    const optOut = await agent.nextLiveTurn(v, "Please don't call again");
    expect(optOut.optOut).toBe(true);
    expect(optOut.replyText).toMatch(SCRIPT[lang]);
    expect(optOut.replyText).not.toBe((await agent.nextLiveTurn(view(t, { results: ['a', 'b'] }), 'ok')).replyText);
  });
});
