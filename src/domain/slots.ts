import { DAY_MS, addDays, jstDateString, jstDayOfWeek, jstToUtc } from "./time";

/**
 * Reservation availability. Creators define weekly windows (per weekday) and date overrides
 * (extra windows, or "unavailable" blocks). Busy ranges (existing reservations) are subtracted.
 */
export interface WeeklyWindow {
  dayOfWeek: number; // 0 = Sunday
  startMinute: number;
  endMinute: number;
}

export interface DateOverride {
  date: string; // YYYY-MM-DD (JST)
  startMinute: number;
  endMinute: number;
  isAvailable: boolean;
}

export interface BusyRange {
  start: Date;
  end: Date;
}

export interface Slot {
  start: Date;
  end: Date;
}

export interface SlotQuery {
  fromDate: string; // JST date
  days: number;
  durationMinutes: number;
  stepMinutes?: number;
  now: Date;
  minLeadMinutes: number;
  maxAdvanceDays: number;
}

type Range = [number, number]; // minutes of day

function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

function subtractRange(ranges: Range[], cut: Range): Range[] {
  const out: Range[] = [];
  for (const [s, e] of ranges) {
    if (cut[1] <= s || cut[0] >= e) {
      out.push([s, e]);
      continue;
    }
    if (cut[0] > s) out.push([s, cut[0]]);
    if (cut[1] < e) out.push([cut[1], e]);
  }
  return out;
}

/** Available minute ranges for one JST date. Date overrides that are "available" replace the weekly pattern. */
export function windowsForDate(date: string, weekly: WeeklyWindow[], overrides: DateOverride[]): Range[] {
  const dayOverrides = overrides.filter((o) => o.date === date);
  const positive = dayOverrides.filter((o) => o.isAvailable);
  const dow = jstDayOfWeek(jstToUtc(date, 12 * 60));
  let ranges: Range[] =
    positive.length > 0
      ? positive.map((o) => [o.startMinute, o.endMinute])
      : weekly.filter((w) => w.dayOfWeek === dow).map((w) => [w.startMinute, w.endMinute]);
  ranges = mergeRanges(ranges);
  for (const block of dayOverrides.filter((o) => !o.isAvailable)) {
    ranges = subtractRange(ranges, [block.startMinute, block.endMinute]);
  }
  return ranges;
}

export function availableSlots(
  q: SlotQuery,
  weekly: WeeklyWindow[],
  overrides: DateOverride[],
  busy: BusyRange[],
): Slot[] {
  const step = q.stepMinutes ?? 30;
  const earliest = q.now.getTime() + q.minLeadMinutes * 60_000;
  const latest = q.now.getTime() + q.maxAdvanceDays * DAY_MS;
  const slots: Slot[] = [];
  for (let i = 0; i < q.days; i++) {
    const date = addDays(q.fromDate, i);
    for (const [s, e] of windowsForDate(date, weekly, overrides)) {
      for (let m = Math.ceil(s / step) * step; m + q.durationMinutes <= e; m += step) {
        const start = jstToUtc(date, m);
        const end = new Date(start.getTime() + q.durationMinutes * 60_000);
        if (start.getTime() < earliest || start.getTime() > latest) continue;
        const overlaps = busy.some((b) => start < b.end && end > b.start);
        if (!overlaps) slots.push({ start, end });
      }
    }
  }
  return slots;
}

export function isSlotAvailable(
  start: Date,
  durationMinutes: number,
  weekly: WeeklyWindow[],
  overrides: DateOverride[],
  busy: BusyRange[],
): boolean {
  const date = jstDateString(start);
  const startMinute = Math.round((start.getTime() - jstToUtc(date).getTime()) / 60_000);
  const endMinute = startMinute + durationMinutes;
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const fits = windowsForDate(date, weekly, overrides).some(([s, e]) => startMinute >= s && endMinute <= e);
  return fits && !busy.some((b) => start < b.end && end > b.start);
}

export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"] as const;
