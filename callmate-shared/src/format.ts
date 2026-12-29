/** Small formatting helpers shared by app, admin and API (pure, no deps). */

/** '+919840011223' -> '+91 98400 11223'; landlines '+914424913307' -> '+91 44 2491 3307'. */
export function formatPhone(e164: string): string {
  const m = e164.match(/^\+91(\d{10})$/);
  if (!m) return e164;
  const d = m[1];
  if (/^[6-9]/.test(d)) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  if (/^(11|22|33|44|40|80|20)/.test(d)) return `+91 ${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  return `+91 ${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}`;
}

/** '+919962045871' -> '+91 ••••• ••871' (prototype shows '+91 ••••• ••421'). */
export function maskPhone(e164: string): string {
  const last = e164.slice(-3);
  return `${e164.startsWith('+91') ? '+91' : e164.slice(0, 3)} ••••• ••${last}`;
}

export function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0][0].toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Stable hue 0..359 from a string, for avatar colours. */
export function hueOf(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return h;
}

/** 74 -> '1:14' */
export const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** 74 -> '01:14' (live call clock) */
export const fmtClock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** '11:05 AM' in India time. */
export function fmtTime(iso: string | Date, timeZone = 'Asia/Kolkata'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone })
    .replace(/\s?(am|pm)/i, (_m, p: string) => ' ' + p.toUpperCase());
}

/** 'Today' | 'Yesterday' | '12 Nov' relative to now, in India time. */
export function dayGroup(iso: string | Date, now = new Date(), timeZone = 'Asia/Kolkata'): string {
  const key = (d: Date) => d.toLocaleDateString('en-CA', { timeZone });
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const today = key(now), y = new Date(now.getTime() - 86400000);
  if (key(d) === today) return 'Today';
  if (key(d) === key(y)) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone });
}

export function greeting(now = new Date(), timeZone = 'Asia/Kolkata'): string {
  const h = Number(now.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/**
 * Prototype's goal -> questions heuristic (split on commas/and/also/full stops, max 3, capitalised).
 * The mock CallAgentProvider uses this; a real agent will replace it behind the same interface.
 */
export function derivePlan(goal: string): string[] {
  return goal.split(/,|\band\b|\balso\b|\.|\?|;/i).map(s => s.trim()).filter(s => s.length > 3).slice(0, 3)
    .map(s => s.charAt(0).toUpperCase() + s.slice(1));
}

/** Split text into the word/whitespace parts the transcript streams one at a time. */
export const streamParts = (text: string) => text.split(/(\s+)/).filter(p => p.length > 0);

/** Format a call summary into a clean WhatsApp-ready digest message. */
export function formatWhatsAppDigest(opts: {
  name: string;
  numberDisplay: string;
  kind: 'in' | 'out' | 'spam';
  startedAt: string | Date;
  durationSec: number;
  languageName: string;
  summary: string;
  points: { label: string; value: string }[];
  followUps?: { text: string; done: boolean }[];
  assistantName?: string;
}): string {
  const asst = opts.assistantName ?? 'Diya';
  const kindLabel = opts.kind === 'out' ? `Outbound via ${asst}` : opts.kind === 'spam' ? 'Blocked spam' : `Screened by ${asst}`;
  const lines: string[] = [
    `*Callmate Summary · ${opts.name}*`,
    `${kindLabel} · ${dayGroup(opts.startedAt)}, ${fmtTime(opts.startedAt)} · ${fmtDuration(opts.durationSec)} · ${opts.languageName}`,
    opts.numberDisplay,
    '',
    `*Outcome:* ${opts.summary}`,
  ];
  if (opts.points.length) {
    lines.push('', '*Key details:*');
    for (const p of opts.points) lines.push(`• ${p.label}: *${p.value}*`);
  }
  const followUps = opts.followUps ?? [];
  if (followUps.length) {
    lines.push('', '*Follow-ups:*');
    for (const f of followUps) lines.push(`${f.done ? '☑' : '☐'} ${f.text}`);
  }
  lines.push('', `_Handled by ${asst} · Callmate AI_`);
  return lines.join('\n');
}
