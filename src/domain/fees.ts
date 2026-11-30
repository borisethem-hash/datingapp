import { assertYen } from "./pricing";

export type Rounding = "floor" | "round" | "ceil";
export type PaymentFeeBearer = "platform" | "creator";

export interface FeePolicy {
  feeRateBps: number; // 1500 = 15%
  rounding: Rounding;
  paymentFeeBearer: PaymentFeeBearer;
  paymentFeeRateBps: number; // estimated card processing fee, e.g. 360 = 3.6%
}

export interface RevenueSplit {
  gross: number;
  platformFee: number;
  paymentFee: number; // deducted from the creator only when the creator bears processing fees
  creatorNet: number;
  /** Amount the platform keeps from the charge (Stripe application_fee_amount). */
  applicationFee: number;
}

/** Integer-only rounding of (amount * bps / 10000). */
export function applyBps(amount: number, bps: number, rounding: Rounding): number {
  assertYen(amount);
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) throw new RangeError("bps must be 0..10000");
  const numerator = amount * bps;
  const q = Math.floor(numerator / 10000);
  const r = numerator % 10000;
  if (r === 0) return q;
  switch (rounding) {
    case "floor":
      return q;
    case "ceil":
      return q + 1;
    case "round":
      return r * 2 >= 10000 ? q + 1 : q;
  }
}

export function splitRevenue(gross: number, policy: FeePolicy): RevenueSplit {
  assertYen(gross, "gross");
  const platformFee = applyBps(gross, policy.feeRateBps, policy.rounding);
  const rawPaymentFee =
    policy.paymentFeeBearer === "creator" ? applyBps(gross, policy.paymentFeeRateBps, policy.rounding) : 0;
  const paymentFee = Math.min(rawPaymentFee, gross - platformFee);
  const creatorNet = gross - platformFee - paymentFee;
  return { gross, platformFee, paymentFee, creatorNet, applicationFee: gross - creatorNet };
}

export interface RefundSplit {
  refund: number;
  creatorReversal: number;
  platformFeeRefund: number;
}

/**
 * Splits a refund proportionally between creator earnings and platform fee.
 * Cumulative rounding: computed against the running refunded total so that a full refund
 * (in one or several parts) always reverses exactly the original creator net and platform fee.
 */
export function splitRefund(params: {
  gross: number;
  creatorNet: number;
  alreadyRefunded: number;
  alreadyReversed: number;
  refund: number;
}): RefundSplit {
  const { gross, creatorNet, alreadyRefunded, alreadyReversed, refund } = params;
  assertYen(refund, "refund");
  if (refund === 0) throw new RangeError("refund must be > 0");
  if (alreadyRefunded + refund > gross) throw new RangeError("refund exceeds captured amount");
  const totalRefunded = alreadyRefunded + refund;
  const targetReversal =
    totalRefunded === gross ? creatorNet : Math.floor((creatorNet * totalRefunded) / Math.max(gross, 1));
  const creatorReversal = Math.max(0, targetReversal - alreadyReversed);
  return { refund, creatorReversal, platformFeeRefund: refund - creatorReversal };
}
