import "server-only";
import { getEnv, getServiceStatus } from "@/server/env";
import { Errors } from "@/server/errors";
import type { PaymentProvider } from "./types";

export type { PaymentProvider, IntentSnapshot, PayoutState, SavedCard } from "./types";

/**
 * True when the provider definitely refused the request (4xx). Anything else (timeout, 5xx, lost
 * connection) leaves the outcome unknown: the request must be repeated with the SAME idempotency key
 * instead of being treated as failed, otherwise money could move twice.
 */
export function isDefinitiveProviderError(e: unknown): boolean {
  const status = (e as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 409 && status !== 429;
}

/**
 * Returns the configured payment provider, or throws a clear configuration error.
 * Never silently falls back to the simulated provider: outside demo mode it is used only when
 * PAYMENTS_MODE=mock has been set on purpose.
 */
export async function getPaymentProvider(): Promise<PaymentProvider> {
  const env = getEnv();
  if (env.demoMode) return (await import("./demo")).demoPaymentProvider;
  if (env.paymentsMock) return (await import("./demo")).mockPaymentProvider;
  const state = getServiceStatus().payments;
  if (state === "missing") throw Errors.notConfigured("決済サービス（Stripe）");
  if (state === "blocked") {
    throw Errors.payment(
      "本番決済は無効化されています（PAYMENTS_LIVE_ENABLED が true ではありません）。Stripe の審査完了後に運営者が有効化します",
      "live_payments_disabled",
    );
  }
  return (await import("./stripe")).stripePaymentProvider;
}
