import { LANG_IDS, type LangId } from '@callmate/shared';

const LANG_SET = new Set<string>(LANG_IDS);

const SCRIPT_RANGES: [LangId, RegExp][] = [
  ['ta', /[\u0B80-\u0BFF]/g],
  ['hi', /[\u0900-\u097F]/g],
  ['te', /[\u0C00-\u0C7F]/g],
  ['ml', /[\u0D00-\u0D7F]/g],
  ['kn', /[\u0C80-\u0CFF]/g],
  ['bn', /[\u0980-\u09FF]/g],
];

const SHORT_FILLERS = new Set([
  'ok', 'okay', 'k', 'kk', 'yes', 'yeah', 'yep', 'no', 'nope', 'hi', 'hello', 'hey',
  'hmm', 'hm', 'uh', 'um', 'ah', 'oh', 'sure', 'fine', 'alright', 'right', 'thanks', 'thank you', 'bye',
]);

/** Map a BCP-47 language code (e.g. 'hi-IN', 'ta') to a supported LangId, or null. */
export function langFromCode(code?: string | null): LangId | null {
  if (!code) return null;
  const base = code.trim().toLowerCase().split(/[-_]/)[0];
  return LANG_SET.has(base) ? (base as LangId) : null;
}

/** Detect an Indic script from Unicode code points (returns dominant script, or null for Latin/other). */
export function detectScriptLanguage(text: string): LangId | null {
  let best: LangId | null = null;
  let bestCount = 0;
  for (const [lang, re] of SCRIPT_RANGES) {
    const count = text.match(re)?.length ?? 0;
    if (count > bestCount) {
      best = lang;
      bestCount = count;
    }
  }
  return bestCount > 0 ? best : null;
}

/** True for brief 1–2 word interjections ("ok", "hello") that shouldn't flip the conversation language. */
export function isShortFiller(text: string): boolean {
  const norm = text.trim().toLowerCase().replace(/[.!?,…]+/g, '').trim();
  if (!norm) return true;
  if (SHORT_FILLERS.has(norm)) return true;
  const words = norm.split(/\s+/).filter(Boolean);
  return words.length === 1 && norm.length <= 5;
}

/** Resolve the turn's language from native script + an optional STT/LLM language hint. */
export function resolveTurnLanguage(text: string, hint?: LangId | null): LangId | null {
  const script = detectScriptLanguage(text);
  if (script === 'hi' && hint === 'mr') return 'mr';
  if (script) return script;
  return hint ?? null;
}

/**
 * Tracks the active conversation language and switches it when the other party speaks
 * continuously (default: 2 consecutive non-filler turns) in another supported language.
 */
export class LanguageTracker {
  private lang: LangId;
  private streak: { lang: LangId; count: number } | null = null;

  constructor(initial: LangId, private readonly threshold = 2) {
    this.lang = initial;
  }

  get current(): LangId {
    return this.lang;
  }

  observe(text: string, hint?: LangId | null): { switched: boolean; language: LangId; resolved: LangId | null } {
    const resolved = resolveTurnLanguage(text, hint);
    if (!resolved) return { switched: false, language: this.lang, resolved: null };
    if (resolved === this.lang) {
      this.streak = null;
      return { switched: false, language: this.lang, resolved };
    }
    if (isShortFiller(text)) {
      return { switched: false, language: this.lang, resolved };
    }
    if (this.streak?.lang === resolved) {
      this.streak.count += 1;
    } else {
      this.streak = { lang: resolved, count: 1 };
    }
    if (this.streak.count >= this.threshold) {
      this.lang = resolved;
      this.streak = null;
      return { switched: true, language: this.lang, resolved };
    }
    return { switched: false, language: this.lang, resolved };
  }
}
