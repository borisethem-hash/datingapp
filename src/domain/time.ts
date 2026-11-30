/**
 * Japan Standard Time helpers. JST is a fixed UTC+9 offset with no daylight saving time,
 * so conversions can be done with simple arithmetic. Everything is stored in UTC.
 */
export const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** "YYYY-MM-DD" (JST calendar date) for a UTC instant. */
export function jstDateString(at: Date): string {
  return new Date(at.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Day of week (0 = Sunday) in JST. */
export function jstDayOfWeek(at: Date): number {
  return new Date(at.getTime() + JST_OFFSET_MS).getUTCDay();
}

/** Minutes since JST midnight. */
export function jstMinuteOfDay(at: Date): number {
  const d = new Date(at.getTime() + JST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** UTC instant for a JST calendar date + minute of day. */
export function jstToUtc(date: string, minuteOfDay = 0): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, 0, minuteOfDay) - JST_OFFSET_MS);
}

/** Start of the JST day containing `at`, as a UTC instant. */
export function jstStartOfDay(at: Date): Date {
  return jstToUtc(jstDateString(at));
}

export function jstStartOfMonth(at: Date): Date {
  const s = jstDateString(at);
  return jstToUtc(`${s.slice(0, 7)}-01`);
}

export function addDays(date: string, days: number): string {
  return jstDateString(new Date(jstToUtc(date).getTime() + days * DAY_MS));
}

export function minutesToHHMM(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function hhmmToMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) throw new RangeError(`Invalid time: ${value}`);
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || m > 59 || (h === 24 && m !== 0)) throw new RangeError(`Invalid time: ${value}`);
  return h * 60 + m;
}
