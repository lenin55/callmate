import { describe, expect, it } from 'vitest';
import { detectScriptLanguage, isShortFiller, langFromCode, LanguageTracker } from '../../src/lib/lang-detect';

describe('langFromCode', () => {
  it('maps BCP-47 codes to supported LangId values', () => {
    expect(langFromCode('ta-IN')).toBe('ta');
    expect(langFromCode('hi')).toBe('hi');
    expect(langFromCode('en-US')).toBe('en');
    expect(langFromCode('fr-FR')).toBeNull();
    expect(langFromCode(null)).toBeNull();
  });
});

describe('detectScriptLanguage', () => {
  it('detects Indic scripts and returns null for Latin text', () => {
    expect(detectScriptLanguage('வணக்கம் நான் வருகிறேன்')).toBe('ta');
    expect(detectScriptLanguage('नमस्ते भैया कल आऊँगा')).toBe('hi');
    expect(detectScriptLanguage('నమస్కారం రేపు వస్తాను')).toBe('te');
    expect(detectScriptLanguage('Hello I am coming tomorrow')).toBeNull();
  });
});

describe('isShortFiller', () => {
  it('treats brief acknowledgments as fillers', () => {
    expect(isShortFiller('Okay')).toBe(true);
    expect(isShortFiller('Hello!')).toBe(true);
    expect(isShortFiller('Yes')).toBe(true);
    expect(isShortFiller('I will leave it at the gate')).toBe(false);
    expect(isShortFiller('நான் நாளைக்கு வருகிறேன்')).toBe(false);
  });
});

describe('LanguageTracker', () => {
  it('ignores single-turn interjections and switches after 2 consecutive turns in another language', () => {
    const tracker = new LanguageTracker('en');

    // Short filler in Hindi/English does not switch
    expect(tracker.observe('Okay', 'hi')).toEqual({ switched: false, language: 'en', resolved: 'hi' });

    // 1st substantial turn in Tamil does not switch yet
    expect(tracker.observe('நான் நாளைக்கு காலைல வருகிறேன்', 'ta')).toEqual({ switched: false, language: 'en', resolved: 'ta' });
    expect(tracker.current).toBe('en');

    // Returning to English resets the streak
    expect(tracker.observe('Actually I will come at 5 PM', 'en')).toEqual({ switched: false, language: 'en', resolved: 'en' });

    // Two consecutive turns in Hindi triggers a switch on the 2nd turn
    expect(tracker.observe('भैया कल सुबह दस बजे आऊँगा', 'hi')).toEqual({ switched: false, language: 'en', resolved: 'hi' });
    expect(tracker.observe('गेट पर पार्सल रख दूँ क्या?', 'hi')).toEqual({ switched: true, language: 'hi', resolved: 'hi' });
    expect(tracker.current).toBe('hi');
  });
});
