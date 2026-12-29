import { describe, expect, it } from 'vitest';
import { renderOpening } from '@callmate/shared';
import { isBlockedDialNumber } from '../../src/lib/dial-safety';
import { planHash } from '../../src/lib/plan-hash';
import { guardScript, startsWithOpening } from '../../src/lib/script-guard';
import { templateProblems } from '../../src/modules/admin/config';

const opening = renderOpening({ lang: 'en', assistant: 'Diya', displayName: 'Lenin' });

describe('planHash', () => {
  const base = { number: '+914424913307', language: 'ta', plan: ['Dolo 650 in stock?', 'Price'], openingText: 'Hi' };
  it('is stable for the same input', () => {
    expect(planHash(base)).toBe(planHash({ ...base, plan: [...base.plan] }));
    expect(planHash(base)).toMatch(/^[a-f0-9]{64}$/);
  });
  it('changes when anything the user confirms changes', () => {
    const h = planHash(base);
    expect(planHash({ ...base, number: '+914424913308' })).not.toBe(h);
    expect(planHash({ ...base, language: 'en' })).not.toBe(h);
    expect(planHash({ ...base, plan: ['Dolo 650 in stock?'] })).not.toBe(h);
    expect(planHash({ ...base, openingText: 'Hello' })).not.toBe(h);
  });
});

describe('ScriptGuard', () => {
  it('keeps a script that already opens with the disclosure, adding its translation', () => {
    const ta = renderOpening({ lang: 'ta', assistant: 'Diya', displayName: 'Lenin', nativeRefs: { ta: 'லெனின் அவர்களின்' } });
    const out = guardScript([{ who: 'cm', text: ta.text }, { who: 'them', text: 'சொல்லுங்க' }], ta);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ who: 'cm', text: ta.text, tr: ta.tr });
  });
  it('accepts a first line that starts with the exact opening', () => {
    const script = [{ who: 'cm' as const, text: `${opening.text} I'd like to book a table.` }];
    expect(guardScript(script, opening)).toEqual(script);
  });
  it('prepends the opening when a provider forgets it', () => {
    const out = guardScript([{ who: 'cm', text: 'Is Dolo 650 in stock?' }], opening);
    expect(out[0]).toEqual({ who: 'cm', text: opening.text });
    expect(out).toHaveLength(2);
    expect(startsWithOpening(out, opening)).toBe(true);
  });
  it('prepends when the other side speaks first or the script is empty', () => {
    expect(guardScript([{ who: 'them', text: opening.text }], opening)[0].who).toBe('cm');
    expect(guardScript([], opening)).toEqual([{ who: 'cm', text: opening.text }]);
  });
  it('does not accept a paraphrased disclosure', () => {
    const out = guardScript([{ who: 'cm', text: "Hi, this is Diya, Lenin's assistant." }], opening);
    expect(out[0].text).toBe(opening.text);
  });
});

describe('dial safety', () => {
  it('refuses emergency and short codes', () => {
    for (const n of ['+91112', '+911121', '+9110800', '+91100123', '+911098']) expect(isBlockedDialNumber(n)).toBe(true);
  });
  it('allows ordinary numbers, including Delhi landlines that share a prefix', () => {
    for (const n of ['+914424913307', '+919840011223', '+911123456789', '+911001234567']) expect(isBlockedDialNumber(n)).toBe(false);
  });
});

describe('template validation', () => {
  it('requires {user} and the word AI in the disclosure', () => {
    expect(templateProblems({ disclosure: "Hi, I'm {assistant}, {user} AI assistant.", recordingNotice: 'Recorded.' })).toEqual([]);
    expect(templateProblems({ disclosure: "Hi, I'm {assistant}, {user} assistant.", recordingNotice: 'Recorded.' })).toHaveLength(1);
    expect(templateProblems({ disclosure: "Hi, I'm the AI assistant.", recordingNotice: 'Recorded.' })).toHaveLength(1);
    expect(templateProblems({ disclosure: 'Hi, {user} MAIL bot', recordingNotice: ' ' })).toHaveLength(2);
  });
  it('renders an edited template as the opening', () => {
    const o = renderOpening({ lang: 'en', assistant: 'Rhea', displayName: 'Asha', template: { disclosure: 'Hello, {assistant} here, {user} AI assistant.', recordingNotice: 'Calls are recorded.' } });
    expect(o.text).toBe("Hello, Rhea here, Asha's AI assistant. Calls are recorded.");
  });
});
