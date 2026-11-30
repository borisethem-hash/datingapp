import "server-only";
import { getEnv, getServiceStatus } from "@/server/env";
import { Errors } from "@/server/errors";
import type { PaymentProvider } from "./types";

export type { PaymentProvider, IntentSnapshot, SavedCard } from "./types";

/**
 * Returns the configured payment provider, or throws a clear configuration error.
 * Never silently falls back to the demo provider outside demo mode.
 */
export async function getPaymentProvider(): Promise<PaymentProvider> {
  const env = getEnv();
  if (env.demoMode) return (await import("./demo")).demoPaymentProvider;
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
