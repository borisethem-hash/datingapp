import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { apiRoute } from "@/server/http/route";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";
import { handleStripeEvent, markWebhook, recordWebhookEvent } from "@/server/services/payments";

/**
 * Stripe webhooks (platform + Connect). Signature is verified against the raw body before anything
 * else. Events are deduplicated (webhook_events unique key) and every handler is idempotent, so
 * duplicate, delayed and out-of-order deliveries are safe. Failures return 500 so Stripe retries.
 */
export const POST = apiRoute({ auth: "none", csrf: false, allowDuringMaintenance: true }, async ({ req }) => {
  const env = getEnv();
  if (env.demoMode) throw Errors.notFound();
  const raw = await req.text();
  const signature = req.headers.get("stripe-signature");
  const { verifyStripeWebhook } = await import("@/server/providers/payments/stripe");
  let event: Stripe.Event | null = null;
  for (const secret of [env.stripeWebhookSecret, env.stripeConnectWebhookSecret]) {
    if (!secret) continue;
    try {
      event = verifyStripeWebhook(raw, signature, secret);
      break;
    } catch {
      // try the next secret
    }
  }
  if (!event) return NextResponse.json({ error: "invalid signature" }, { status: 400 });

  const provider = event.account ? "stripe_connect" : "stripe";
  const state = await recordWebhookEvent(provider, event.id, event.type, event);
  if (state === "duplicate") return { received: true, duplicate: true };
  try {
    const result = await handleStripeEvent(event);
    await markWebhook(provider, event.id, result);
    return { received: true };
  } catch (e) {
    await markWebhook(provider, event.id, "failed", e instanceof Error ? e.message : "handler failed");
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
});
