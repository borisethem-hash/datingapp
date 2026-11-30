/**
 * Date-range handling for the admin dashboard. Dates are calendar days in Asia/Tokyo
 * ("YYYY-MM-DD"); the range is [from 00:00 JST, to+1 00:00 JST).
 */
export type Granularity = "day" | "week" | "month";

export interface DashboardRange {
  fromStr: string;
  toStr: string;
  from: Date;
  to: Date;
  granularity: Granularity;
  preset: string | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366 * 3;

export function todayJst(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function utc(s: string): Date {
  return new Date(`${s}T00:00:00Z`);
}
function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function addDays(s: string, n: number): string {
  const d = utc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}
function daysBetween(a: string, b: string): number {
  return Math.round((utc(b).getTime() - utc(a).getTime()) / 86400000);
}
function valid(s: string | undefined): s is string {
  return !!s && DAY.test(s) && !Number.isNaN(utc(s).getTime()) && fmt(utc(s)) === s;
}

export const PRESETS = [
  { key: "7d", label: "過去7日" },
  { key: "30d", label: "過去30日" },
  { key: "90d", label: "過去90日" },
  { key: "this_month", label: "今月" },
  { key: "last_month", label: "先月" },
  { key: "12m", label: "過去12か月" },
] as const;

function presetRange(key: string, today: string): { from: string; to: string } | null {
  switch (key) {
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "90d":
      return { from: addDays(today, -89), to: today };
    case "this_month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "last_month": {
      const firstThis = utc(`${today.slice(0, 7)}-01`);
      const lastPrev = new Date(firstThis.getTime() - 86400000);
      return { from: `${fmt(lastPrev).slice(0, 7)}-01`, to: fmt(lastPrev) };
    }
    case "12m": {
      const d = utc(`${today.slice(0, 7)}-01`);
      d.setUTCMonth(d.getUTCMonth() - 11);
      return { from: fmt(d), to: today };
    }
    default:
      return null;
  }
}

function autoGranularity(days: number): Granularity {
  if (days <= 62) return "day";
  if (days <= 200) return "week";
  return "month";
}

export function parseRange(sp: { from?: string; to?: string; preset?: string; g?: string }, now = new Date()): DashboardRange {
  const today = todayJst(now);
  let from: string;
  let to: string;
  let preset: string | null = null;
  if (valid(sp.from) && valid(sp.to)) {
    from = sp.from;
    to = sp.to;
    if (from > to) [from, to] = [to, from];
    if (daysBetween(from, to) > MAX_DAYS) from = addDays(to, -MAX_DAYS);
  } else {
    preset = sp.preset && presetRange(sp.preset, today) ? sp.preset : "30d";
    ({ from, to } = presetRange(preset, today)!);
  }
  const days = daysBetween(from, to) + 1;
  const granularity: Granularity = sp.g === "day" || sp.g === "week" || sp.g === "month" ? sp.g : autoGranularity(days);
  return {
    fromStr: from,
    toStr: to,
    from: new Date(`${from}T00:00:00+09:00`),
    to: new Date(`${addDays(to, 1)}T00:00:00+09:00`),
    granularity,
    preset,
  };
}

/** Bucket keys matching Postgres date_trunc(granularity, ts at time zone 'Asia/Tokyo') formatted YYYY-MM-DD. */
export function bucketKeys(r: Pick<DashboardRange, "fromStr" | "toStr" | "granularity">): string[] {
  const keys: string[] = [];
  let cur: Date;
  if (r.granularity === "day") cur = utc(r.fromStr);
  else if (r.granularity === "week") {
    cur = utc(r.fromStr);
    cur.setUTCDate(cur.getUTCDate() - ((cur.getUTCDay() + 6) % 7)); // ISO week starts on Monday
  } else cur = utc(`${r.fromStr.slice(0, 7)}-01`);
  const end = utc(r.toStr).getTime();
  while (cur.getTime() <= end && keys.length < 1200) {
    keys.push(fmt(cur));
    if (r.granularity === "day") cur.setUTCDate(cur.getUTCDate() + 1);
    else if (r.granularity === "week") cur.setUTCDate(cur.getUTCDate() + 7);
    else cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  return keys;
}

export function bucketLabel(key: string, g: Granularity): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  if (g === "month") return `${y}/${m}`;
  return g === "week" ? `${m}/${d}週` : `${m}/${d}`;
}
