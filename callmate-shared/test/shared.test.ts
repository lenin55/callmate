import { describe, it, expect } from 'vitest';
import {
  assistantNameOf, canUseVoice, DEFAULT_OPENINGS, derivePlan, formatPhone, formatWhatsAppDigest, initialsOf,
  LANG_IDS, maskPhone, PhoneZ, renderOpening, tamilPossessive, TemplateUpdateZ, toneForContact, VOICES,
} from '../src';

describe('renderOpening', () => {
  it('matches the English opening for default and custom assistant names', () => {
    expect(renderOpening({ lang: 'en', assistant: 'Diya', displayName: 'Lenin' }).text)
      .toBe("Hi, I'm Diya, Lenin's AI assistant from Callmate. This call may be recorded.");
    expect(renderOpening({ lang: 'en', assistant: 'Jessi', displayName: 'Lenin' }).text)
      .toBe("Hi, I'm Jessi, Lenin's AI assistant from Callmate. This call may be recorded.");
  });
  it('matches the Tamil opening with a native-script name', () => {
    const o = renderOpening({ lang: 'ta', assistant: 'Diya', displayName: 'Lenin', nativeRefs: { ta: 'லெனின் அவர்களின்' } });
    expect(o.text).toBe('வணக்கம்ங்க, நான் லெனினோட AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன். இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.');
    expect(o.tr).toBe("Hello, I'm Lenin's AI assistant, calling from Callmate. This call may be recorded.");
  });
  it('keeps the AI disclosure, the user and the recording notice in every language', () => {
    const record: Record<(typeof LANG_IDS)[number], RegExp> = {
      en: /recorded/, ta: /ரெக்கார்ட்/, hi: /रिकॉर्ड/, te: /రికార్డ్/, ml: /റെക്കോർഡ്/, kn: /ರೆಕಾರ್ಡ್/, bn: /রেকর্ড/, mr: /रेकॉर्ड/,
    };
    for (const lang of LANG_IDS) {
      const t = DEFAULT_OPENINGS[lang];
      expect(TemplateUpdateZ.safeParse(t).success).toBe(true);
      expect(t.disclosure).toContain('{user}');
      expect(t.disclosure).toContain('Callmate');
      expect(t.disclosure).toMatch(/\bAI\b/);
      expect(t.recordingNotice).toMatch(record[lang]);
    }
  });
  it('speaks Tamil names the casual way', () => {
    expect(['லெனின்', 'ஆஷா', 'மணி', 'Lenin'].map(tamilPossessive)).toEqual(['லெனினோட', 'ஆஷாவோட', 'மணியோட', 'Lenin-ஓட']);
    expect(renderOpening({ lang: 'ta', assistant: 'Diya', displayName: 'Lenin' }).text).toContain('நான் Lenin-ஓட AI அசிஸ்டன்ட்');
  });
});

describe('voices & assistant names', () => {
  it('tiers 8 modern Indian voices across Starter (2F+2M), Individual (6), and Pro/Business (8)', () => {
    expect(VOICES).toHaveLength(8);
    expect(canUseVoice('starter', 'diya')).toBe(true);
    expect(canUseVoice('starter', 'arjun')).toBe(true);
    expect(canUseVoice('starter', 'rhea')).toBe(true);
    expect(canUseVoice('starter', 'kabir')).toBe(true);
    expect(canUseVoice('starter', 'ananya')).toBe(false);
    expect(canUseVoice('individual', 'ananya')).toBe(true);
    expect(canUseVoice('individual', 'dev')).toBe(true);
    expect(canUseVoice('individual', 'tara')).toBe(false);
    expect(canUseVoice('pro', 'tara')).toBe(true);
    expect(canUseVoice('business', 'aditya')).toBe(true);
  });

  it('uses custom assistantName when set and falls back to voice name', () => {
    expect(assistantNameOf({ voice: 'diya', assistantName: null })).toBe('Diya');
    expect(assistantNameOf({ voice: 'arjun', assistantName: '   ' })).toBe('Arjun');
    expect(assistantNameOf({ voice: 'diya', assistantName: 'Jessi' })).toBe('Jessi');
  });
});
describe('format', () => {
  it('derives a plan like the prototype', () => {
    expect(derivePlan('Ask if they deliver on Sundays and what the charge is')).toEqual(['Ask if they deliver on Sundays', 'What the charge is']);
  });
  it('formats and masks numbers', () => {
    expect(formatPhone('+919840011223')).toBe('+91 98400 11223');
    expect(formatPhone('+914424913307')).toBe('+91 44 2491 3307');
    expect(maskPhone('+919000000421')).toBe('+91 ••••• ••421');
    expect(initialsOf("Dr. Meena's Clinic")).toBe('DM');
  });
});
describe('PhoneZ', () => {
  it('needs exactly 10 digits after +91, 8-15 digits elsewhere', () => {
    for (const ok of ['+919840011223', '+914424913307', '+14155552671', '+447911123456']) expect(PhoneZ.safeParse(ok).success).toBe(true);
    for (const bad of ['+9112345', '+91112', '+9198400112234', '9840011223', '+1415555', '+0123456789']) expect(PhoneZ.safeParse(bad).success).toBe(false);
  });
});

describe('solopreneur helpers', () => {
  it('formats a WhatsApp digest with key points and follow-ups', () => {
    const out = formatWhatsAppDigest({
      name: 'Ganesh Medicals',
      numberDisplay: '+91 44 2491 3307',
      kind: 'out',
      startedAt: '2026-11-29T08:30:00.000Z',
      durationSec: 65,
      languageName: 'Tamil',
      summary: 'Dolo 650 in stock.',
      points: [{ label: 'Stock', value: '2 strips' }],
      followUps: [{ text: 'Keep ₹62 ready', done: false }],
      assistantName: 'Kavya',
    });
    expect(out).toContain('*Callmate Summary · Ganesh Medicals*');
    expect(out).toContain('• Stock: *2 strips*');
    expect(out).toContain('☐ Keep ₹62 ready');
    expect(out).toContain('_Handled by Kavya · Callmate AI_');
  });

  it('derives tone using contact category and explicit tone', () => {
    expect(toneForContact('Rohan Mehta', 'Lead', { category: 'CLIENT', tone: 'PROFESSIONAL' })).toBe('work');
    expect(toneForContact('Amma', 'Family', { category: 'PERSONAL', tone: 'WARM' })).toBe('family');
    expect(toneForContact('Karthik', 'Plumber', { category: 'VENDOR', tone: 'CASUAL' })).toBe('business');
  });
});
