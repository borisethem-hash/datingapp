/**
 * Call pricing rules. All amounts are integer JPY.
 * Billing: billable minutes = ceil(connected seconds / 60), capped at the authorised maximum.
 */

export function assertYen(value: number, label = "amount"): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer yen value (got ${value})`);
  }
}

export function authorizationAmount(pricePerMinute: number, maxMinutes: number): number {
  assertYen(pricePerMinute, "pricePerMinute");
  if (!Number.isSafeInteger(maxMinutes) || maxMinutes < 1) throw new RangeError("maxMinutes must be >= 1");
  return pricePerMinute * maxMinutes;
}

export function billableMinutes(connectedSeconds: number, maxMinutes: number): number {
  if (!Number.isFinite(connectedSeconds) || connectedSeconds < 0) throw new RangeError("connectedSeconds must be >= 0");
  const seconds = Math.floor(connectedSeconds);
  if (seconds === 0) return 0;
  return Math.min(Math.ceil(seconds / 60), maxMinutes);
}

export interface CallCharge {
  connectedSeconds: number;
  billedMinutes: number;
  amount: number;
}

export function computeCallCharge(connectedSeconds: number, pricePerMinute: number, maxMinutes: number): CallCharge {
  assertYen(pricePerMinute, "pricePerMinute");
  const billedMinutes = billableMinutes(connectedSeconds, maxMinutes);
  const amount = billedMinutes * pricePerMinute;
  // Never above the authorised amount.
  const cap = authorizationAmount(pricePerMinute, maxMinutes);
  return { connectedSeconds: Math.floor(connectedSeconds), billedMinutes, amount: Math.min(amount, cap) };
}

export interface PriceRules {
  minPricePerMinute: number;
  maxPricePerMinute: number;
  priceStep: number;
}

export function validatePrice(price: number, rules: PriceRules): string | null {
  if (!Number.isSafeInteger(price)) return "料金は整数で入力してください";
  if (price < rules.minPricePerMinute) return `料金は${rules.minPricePerMinute}円以上で設定してください`;
  if (price > rules.maxPricePerMinute) return `料金は${rules.maxPricePerMinute}円以下で設定してください`;
  if (price % rules.priceStep !== 0) return `料金は${rules.priceStep}円単位で設定してください`;
  return null;
}

/** Max-minute choices offered at checkout (never above the platform maximum or the time left before the next booking). */
export function maxMinuteOptions(platformMax: number, limit?: number): number[] {
  const cap = Math.max(0, Math.min(platformMax, limit ?? platformMax));
  const base = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180].filter((m) => m <= cap);
  if (cap > 0 && !base.includes(cap)) base.push(cap);
  return base.sort((a, b) => a - b);
}

/** Seconds of connection after which the call must be ended to stay within the authorisation. */
export function hardLimitSeconds(maxMinutes: number): number {
  return maxMinutes * 60;
}

/** Japanese consumption tax included in a tax-inclusive amount (内税), rounded down. */
export function includedTax(amount: number, taxRateBps: number): number {
  assertYen(amount);
  return Math.floor((amount * taxRateBps) / (10000 + taxRateBps));
}
