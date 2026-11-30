const TZ = "Asia/Tokyo";

export function yen(amount: number | null | undefined): string {
  return `${(amount ?? 0).toLocaleString("ja-JP")}円`;
}

export function perMinute(price: number): string {
  return `${price.toLocaleString("ja-JP")}円/分`;
}

/** 625 -> "10:25", 3725 -> "1:02:05" */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** 625 -> "10分25秒" */
export function durationJa(totalSeconds: number | null | undefined): string {
  const s = Math.max(0, Math.floor(totalSeconds ?? 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}時間${m}分`;
  if (m > 0) return sec > 0 ? `${m}分${sec}秒` : `${m}分`;
  return `${sec}秒`;
}

function toDate(v: Date | string | number): Date {
  return v instanceof Date ? v : new Date(v);
}

export function dateTimeJa(v: Date | string | number | null | undefined): string {
  if (!v) return "-";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(toDate(v));
}

export function dateJa(v: Date | string | number | null | undefined): string {
  if (!v) return "-";
  return new Intl.DateTimeFormat("ja-JP", { timeZone: TZ, year: "numeric", month: "long", day: "numeric" }).format(toDate(v));
}

export function shortDateTimeJa(v: Date | string | number | null | undefined): string {
  if (!v) return "-";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: TZ,
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(toDate(v));
}

export function timeJa(v: Date | string | number): string {
  return new Intl.DateTimeFormat("ja-JP", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(toDate(v));
}

export function relativeJa(v: Date | string | number | null | undefined, now = Date.now()): string {
  if (!v) return "-";
  const diff = Math.round((now - toDate(v).getTime()) / 1000);
  if (diff < 60) return "たった今";
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}日前`;
  return dateJa(v);
}

export function percent(v: number, digits = 1): string {
  return `${(v * 100).toFixed(digits)}%`;
}
