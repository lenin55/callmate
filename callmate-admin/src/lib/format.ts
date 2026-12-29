import { LANG, type LangId } from '@callmate/shared';

const TZ = 'Asia/Kolkata';

const yearOf = (d: Date) => d.toLocaleDateString('en-IN', { year: 'numeric', timeZone: TZ });

/** '25 Nov, 11:05 AM' in India time (the product's home timezone); the year is added when it isn't this year. */
export function fmtDateTime(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: yearOf(d) === yearOf(now) ? undefined : 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ,
  }).replace(/\s?(am|pm)/i, (_m, p: string) => ' ' + p.toUpperCase());
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
}

/** '3 min ago', '2 h ago', else the date. */
export function fmtRelative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'Never';
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return fmtDate(iso);
}

export const langName = (id: LangId) => LANG[id]?.name ?? id;

export const fmtInt = (n: number) => n.toLocaleString('en-IN');
/** 0.9 -> '90%' (the API sends rates as 0..1). */
export const fmtPct = (r: number) => `${Math.round(r * 100)}%`;
