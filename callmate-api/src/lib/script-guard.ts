import type { RenderedOpening } from '@callmate/shared';
import type { ScriptLine } from '../providers/types';

/**
 * Enforces the disclosure non-negotiable on any provider's script: the first line must be the assistant
 * saying the rendered opening, verbatim, before anything else. A first line that *starts* with the opening
 * (e.g. "…This call may be recorded. I'd like to book a table.") is kept as is. Otherwise the opening is
 * prepended as its own line. Returns a new array; the input is not mutated.
 */
export function guardScript(script: ScriptLine[], opening: RenderedOpening): ScriptLine[] {
  const first = script[0];
  if (first && first.who === 'cm' && first.text.startsWith(opening.text)) {
    const tr = first.text === opening.text ? (opening.tr ?? first.tr) : first.tr;
    return [{ ...first, ...(tr ? { tr } : {}) }, ...script.slice(1)];
  }
  return [{ who: 'cm', text: opening.text, ...(opening.tr ? { tr: opening.tr } : {}) }, ...script];
}

/** True when `script` already satisfies the guard (used by tests and as a cheap assertion). */
export const startsWithOpening = (script: ScriptLine[], opening: RenderedOpening) =>
  script[0]?.who === 'cm' && script[0].text.startsWith(opening.text);
