import type { LangId } from '@callmate/shared';

/** CSS class that puts a language's own Noto face first, so Indian scripts never fall back to a system font. */
export const scriptClass = (lang: LangId) => `script-${lang}`;
