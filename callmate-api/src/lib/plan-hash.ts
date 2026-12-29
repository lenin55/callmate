import { createHash } from 'node:crypto';

/**
 * Fingerprint of exactly what the user confirms: who is called, in which language, what will be asked
 * and the opening line. Any edit (or a template change) produces a new hash, so a stale confirm fails.
 */
export function planHash(input: { number: string; language: string; plan: string[]; openingText: string }): string {
  return createHash('sha256')
    .update(JSON.stringify([input.number, input.language, input.plan, input.openingText]))
    .digest('hex');
}
