/** India has no DST, so IST is a fixed UTC+05:30 offset. */
const IST_OFFSET_MS = 330 * 60_000;
export const DAY_MS = 86_400_000;

/** Start of the IST calendar day containing `d`, as a UTC instant. */
export function istDayStart(d: Date = new Date()): Date {
  const shifted = d.getTime() + IST_OFFSET_MS;
  return new Date(shifted - (shifted % DAY_MS) - IST_OFFSET_MS);
}

/** 'YYYY-MM-DD' of the IST day containing `d`. */
export function istDateKey(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The UTC instant for an IST wall-clock time on the IST day `dayStart` (from `istDayStart`). */
export function atIst(dayStart: Date, hour: number, minute: number): Date {
  return new Date(dayStart.getTime() + (hour * 60 + minute) * 60_000);
}

/** Single-letter weekday label (Mon = 'M') for the IST day containing `d`. */
export function istDayInitial(d: Date): string {
  const dow = new Date(d.getTime() + IST_OFFSET_MS).getUTCDay();
  return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][dow];
}
