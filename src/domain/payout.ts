import { DAY_MS, jstDateString, jstToUtc } from "./time";

/**
 * Internal earnings hold: an earning becomes "available" `holdDays` after the payment was
 * captured, at 00:00 JST of the following day (so creators see a clean calendar date).
 * Actual bank arrival additionally depends on Stripe (account review, balance availability,
 * payout schedule, bank holidays) and is shown separately once Stripe reports it.
 */
export function holdUntil(capturedAt: Date, holdDays: number): Date {
  if (!Number.isInteger(holdDays) || holdDays < 0) throw new RangeError("holdDays must be >= 0");
  const target = new Date(capturedAt.getTime() + holdDays * DAY_MS);
  if (holdDays === 0) return target;
  // Round up to the next JST midnight.
  const nextMidnight = jstToUtc(jstDateString(new Date(target.getTime() + DAY_MS)));
  return nextMidnight;
}

export function isReleasable(holdUntilAt: Date | null, now: Date): boolean {
  return holdUntilAt !== null && holdUntilAt.getTime() <= now.getTime();
}

/** JST calendar date shown to creators as "支払予定日". */
export function scheduledPayoutDate(holdUntilAt: Date): string {
  return jstDateString(holdUntilAt);
}

export const EARNING_STATUSES = ["pending", "held", "available", "processing", "paid", "failed", "reversed"] as const;
export type EarningStatus = (typeof EARNING_STATUSES)[number];

export const EARNING_STATUS_LABELS: Record<EarningStatus, string> = {
  pending: "決済確認中",
  held: "保留中",
  available: "支払可能",
  processing: "支払い処理中",
  paid: "支払い済み",
  failed: "支払い失敗",
  reversed: "取消",
};
