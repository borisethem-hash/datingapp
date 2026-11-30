import "server-only";
import Stripe from "stripe";
import { getEnv, stripeMode } from "@/server/env";
import type { IntentSnapshot, IntentStatus, PaymentProvider } from "./types";

/**
 * Stripe adapter.
 *  - Authorisation: PaymentIntent with capture_method=manual (card only, JPY).
 *  - Funds flow: destination charge (transfer_data.destination = creator's connected account);
 *    the platform keeps `application_fee_amount`, set at capture time from the final amount.
 *  - Connected accounts use a MANUAL payout schedule; the platform's payout job triggers payouts
 *    after the internal hold period. Funds sit in the creator's own Stripe balance, never in an
 *    internal wallet. (See ARCHITECTURE.md "Funds flow" – requires legal / Stripe confirmation.)
 */
let client: Stripe | null = null;

export function stripeClient(): Stripe {
  const env = getEnv();
  if (!env.stripeSecretKey) throw new Error("STRIPE_SECRET_KEY is not set");
  if (!client) {
    client = new Stripe(env.stripeSecretKey, {
      maxNetworkRetries: 2,
      timeout: 20_000,
      appInfo: { name: "TalkRoom" },
    });
  }
  return client;
}

function toSnapshot(pi: Stripe.PaymentIntent): IntentSnapshot {
  const charge = typeof pi.latest_charge === "object" && pi.latest_charge ? pi.latest_charge : null;
  const chargeId = charge?.id ?? (typeof pi.latest_charge === "string" ? pi.latest_charge : null);
  const transfer = charge?.transfer;
  return {
    intentId: pi.id,
    status: pi.status as IntentStatus,
    amount: pi.amount,
    amountCapturable: pi.amount_capturable,
    amountReceived: pi.amount_received,
    chargeId,
    transferId: typeof transfer === "string" ? transfer : (transfer?.id ?? null),
    clientSecret: pi.client_secret,
    lastErrorCode: pi.last_payment_error?.decline_code ?? pi.last_payment_error?.code ?? null,
    lastErrorMessage: pi.last_payment_error?.message ?? null,
    metadata: (pi.metadata ?? {}) as Record<string, string>,
  };
}

export const stripePaymentProvider: PaymentProvider = {
  kind: "stripe",
  get mode() {
    return stripeMode();
  },
  async ensureCustomer({ userId, email, existing }) {
    if (existing) return existing;
    const customer = await stripeClient().customers.create(
      { email: email ?? undefined, metadata: { userId } },
      { idempotencyKey: `customer:${userId}` },
    );
    return customer.id;
  },
  async createAuthorization(input) {
    const params: Stripe.PaymentIntentCreateParams = {
      amount: input.amount,
      currency: "jpy",
      capture_method: "manual",
      allowed_payment_method_types: ["card"],
      customer: input.customerRef ?? undefined,
      description: input.description,
      metadata: { sessionId: input.sessionId, platform: "talkroom" },
      payment_method_options: { card: { request_three_d_secure: "automatic" } },
    };
    if (input.connectedAccountId) params.transfer_data = { destination: input.connectedAccountId };
    if (input.saveCard && input.customerRef) params.setup_future_usage = "on_session";
    if (input.paymentMethodId) {
      params.payment_method = input.paymentMethodId;
      params.confirm = true;
      params.return_url = input.returnUrl;
    }
    const pi = await stripeClient().paymentIntents.create(params, { idempotencyKey: input.idempotencyKey });
    return toSnapshot(pi);
  },
  async retrieveIntent(intentId) {
    const pi = await stripeClient().paymentIntents.retrieve(intentId, { expand: ["latest_charge"] });
    return toSnapshot(pi);
  },
  async capture(intentId, { amount, applicationFeeAmount, idempotencyKey }) {
    const params: Stripe.PaymentIntentCaptureParams = { amount_to_capture: amount, expand: ["latest_charge"] };
    if (applicationFeeAmount !== null) params.application_fee_amount = applicationFeeAmount;
    const pi = await stripeClient().paymentIntents.capture(intentId, params, { idempotencyKey });
    return toSnapshot(pi);
  },
  async cancel(intentId, idempotencyKey) {
    const pi = await stripeClient().paymentIntents.cancel(intentId, {}, { idempotencyKey });
    return toSnapshot(pi);
  },
  async refund({ intentId, amount, idempotencyKey, metadata }) {
    // The platform refunds the customer; the creator share is pulled back separately with an exact
    // transfer reversal so that the internal ledger and Stripe always agree to the yen.
    const refund = await stripeClient().refunds.create(
      { payment_intent: intentId, amount, reason: "requested_by_customer", metadata },
      { idempotencyKey },
    );
    const status = refund.status === "succeeded" ? "succeeded" : refund.status === "failed" ? "failed" : refund.status === "canceled" ? "canceled" : "pending";
    return { refundId: refund.id, status };
  },
  async reverseTransfer({ transferId, amount, idempotencyKey }) {
    const reversal = await stripeClient().transfers.createReversal(transferId, { amount }, { idempotencyKey });
    return { reversalId: reversal.id };
  },
  async listCards(customerRef) {
    const list = await stripeClient().paymentMethods.list({ customer: customerRef, type: "card", limit: 10 });
    return list.data.map((pm) => ({
      id: pm.id,
      brand: pm.card?.brand ?? "card",
      last4: pm.card?.last4 ?? "????",
      expMonth: pm.card?.exp_month ?? 0,
      expYear: pm.card?.exp_year ?? 0,
    }));
  },
  async createSetupIntent(customerRef) {
    const si = await stripeClient().setupIntents.create({
      customer: customerRef,
      allowed_payment_method_types: ["card"],
      usage: "on_session",
    });
    return { clientSecret: si.client_secret ?? "" };
  },
  async detachCard(customerRef, paymentMethodId) {
    const pm = await stripeClient().paymentMethods.retrieve(paymentMethodId);
    if (pm.customer !== customerRef) throw new Error("payment method does not belong to customer");
    await stripeClient().paymentMethods.detach(paymentMethodId);
  },
  async createConnectedAccount({ email, creatorId, idempotencyKey }) {
    const account = await stripeClient().accounts.create(
      {
        country: "JP",
        email: email ?? undefined,
        business_type: "individual",
        controller: {
          fees: { payer: "application" },
          losses: { payments: "application" },
          stripe_dashboard: { type: "express" },
          requirement_collection: "stripe",
        },
        capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
        settings: { payouts: { schedule: { interval: "manual" } } },
        metadata: { creatorId, platform: "talkroom" },
      },
      { idempotencyKey },
    );
    return { accountId: account.id };
  },
  async createOnboardingLink(accountId, returnUrl, refreshUrl) {
    const link = await stripeClient().accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      return_url: returnUrl,
      refresh_url: refreshUrl,
      collection_options: { fields: "eventually_due" },
    });
    return { url: link.url };
  },
  async createDashboardLink(accountId) {
    const link = await stripeClient().accounts.createLoginLink(accountId);
    return { url: link.url };
  },
  async retrieveAccount(accountId) {
    const a = await stripeClient().accounts.retrieve(accountId);
    return {
      chargesEnabled: a.charges_enabled,
      payoutsEnabled: a.payouts_enabled,
      detailsSubmitted: a.details_submitted,
      requirementsDue: [...(a.requirements?.currently_due ?? []), ...(a.requirements?.past_due ?? [])],
      disabledReason: a.requirements?.disabled_reason ?? null,
    };
  },
  async createPayout({ accountId, amount, idempotencyKey, metadata }) {
    const payout = await stripeClient().payouts.create(
      { amount, currency: "jpy", metadata },
      { stripeAccount: accountId, idempotencyKey },
    );
    const status = payout.status === "paid" ? "paid" : payout.status === "failed" || payout.status === "canceled" ? "failed" : "processing";
    const arrival = payout.arrival_date ? new Date(payout.arrival_date * 1000).toISOString().slice(0, 10) : null;
    return { payoutId: payout.id, status, arrivalDate: arrival };
  },
};

export function verifyStripeWebhook(rawBody: string, signature: string | null, secret: string): Stripe.Event {
  if (!signature) throw new Error("missing stripe-signature header");
  return stripeClient().webhooks.constructEvent(rawBody, signature, secret);
}
