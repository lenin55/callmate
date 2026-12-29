import { TemplateUpdateZ, renderOpening, voiceName, type LangId, type RenderedOpening } from '@callmate/shared';
import type { TemplateInput } from './api';

/** The sample user every preview is rendered for (the prototype's demo user). */
export const SAMPLE_USER = {
  displayName: 'Lenin',
  assistant: voiceName('diya'),
  nativeRefs: {
    ta: 'லெனின் அவர்களின்', hi: 'लेनिन का', te: 'లెనిన్ గారి', ml: 'ലെനിന്റെ',
    kn: 'ಲೆನಿನ್ ಅವರ', bn: 'লেনিনের', mr: 'लेनिनचा',
  } as Partial<Record<LangId, string>>,
};

type TemplateErrors = Partial<Record<keyof TemplateInput, string>>;

/**
 * Mirrors the server: TemplateUpdateZ lengths, and the disclosure must keep the `{user}` placeholder and the
 * word "AI" so every call opens by saying it's an AI assistant acting for that user.
 */
export function validateTemplate(t: TemplateInput): TemplateErrors {
  const errors: TemplateErrors = {};
  const parsed = TemplateUpdateZ.safeParse(t);
  if (!parsed.success) {
    for (const i of parsed.error.issues) {
      const k = i.path[0] as keyof TemplateInput;
      errors[k] ??= k === 'disclosure' ? 'Disclosure must be 10–300 characters'
        : k === 'recordingNotice' ? 'Recording notice must be 5–200 characters' : 'Translation must be at most 300 characters';
    }
  }
  if (!errors.disclosure) {
    const missing = [!t.disclosure.includes('{user}') && '{user}', !/\bAI\b/.test(t.disclosure) && 'the word “AI”'].filter(Boolean);
    if (missing.length) errors.disclosure = `Disclosure must include ${missing.join(' and ')}`;
  }
  return errors;
}

export function previewOpening(lang: LangId, t: TemplateInput): RenderedOpening {
  return renderOpening({
    lang, assistant: SAMPLE_USER.assistant, displayName: SAMPLE_USER.displayName, nativeRefs: SAMPLE_USER.nativeRefs,
    template: { disclosure: t.disclosure, recordingNotice: t.recordingNotice, translation: t.translation ?? undefined },
  });
}
