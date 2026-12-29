import { BLOCKED_DIAL_PREFIXES } from '@callmate/shared';

const NATIONAL_PREFIXES = [...new Set(BLOCKED_DIAL_PREFIXES.map(p => p.replace(/^\+91/, '')))];

/**
 * True for emergency and short codes Callmate must never dial (112, 108, 1098, …).
 * A prefix only blocks numbers shorter than a full 10-digit Indian subscriber number, so ordinary
 * Delhi landlines such as +91 11 2xxx xxxx are not caught by the "+91112" prefix.
 */
export function isBlockedDialNumber(e164: string): boolean {
  const national = e164.startsWith('+91') ? e164.slice(3) : null;
  if (national === null) return false;
  return national.length < 10 && NATIONAL_PREFIXES.some(p => national.startsWith(p));
}
