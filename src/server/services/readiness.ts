import "server-only";
import { maybeOne, type Queryable } from "@/server/db";
import { getServiceStatus, paymentsSimulated, stripeMode } from "@/server/env";

/**
 * Can calls actually be sold right now? A creator must never appear as "online" while every call
 * request would be refused because a required service or the payout account is missing.
 */
export function missingCallService(): string | null {
  const s = getServiceStatus();
  if (s.voice !== "ok" && s.voice !== "demo") return "音声通話サービス（LiveKit）";
  if (s.payments !== "ok" && s.payments !== "demo") return "決済サービス（Stripe）";
  return null;
}

/** The creator's payout account can receive money in the current payment mode (test / live). */
export async function payoutAccountReady(q: Queryable, creatorId: string): Promise<boolean> {
  // Simulated payments pay nobody out, so no bank account is needed to sell calls.
  if (paymentsSimulated()) return true;
  const row = await maybeOne(
    q,
    "select 1 from public.connected_accounts where creator_id = $1 and charges_enabled and mode = $2",
    [creatorId, stripeMode()],
  );
  return row !== null;
}
