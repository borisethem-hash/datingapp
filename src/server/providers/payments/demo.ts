import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, jsonParam, maybeOne } from "@/server/db";
import type { IntentSnapshot, PaymentProvider } from "./types";

/**
 * DEMO payment provider ("疑似決済"). No money moves and nothing leaves the server.
 * Simulated intents are stored in the embedded demo database; every row created from them is
 * marked mode='demo' and excluded from all live payout / accounting paths.
 */
async function load(intentId: string): Promise<IntentSnapshot | null> {
  const db = await getDb();
  const row = await maybeOne<{ data: IntentSnapshot }>(db, "select data from public.demo_intents where id = $1", [intentId]);
  return row?.data ?? null;
}

async function save(i: IntentSnapshot, idempotencyKey?: string): Promise<IntentSnapshot> {
  const db = await getDb();
  await db.query(
    `insert into public.demo_intents (id, idempotency_key, data) values ($1, $2, $3::jsonb)
     on conflict (id) do update set data = excluded.data, updated_at = now()`,
    [i.intentId, idempotencyKey ?? i.intentId, jsonParam(i)],
  );
  return i;
}

async function mustLoad(intentId: string): Promise<IntentSnapshot> {
  const i = await load(intentId);
  if (!i) throw new Error("demo intent not found");
  return i;
}

/** "承認する（デモ）" in the demo checkout UI. */
export async function demoApproveIntent(intentId: string): Promise<void> {
  const i = await load(intentId);
  if (i && i.status === "requires_payment_method") {
    await save({ ...i, status: "requires_capture", amountCapturable: i.amount, lastErrorCode: null, lastErrorMessage: null });
  }
}

/** "カードを拒否させる（デモ）" – exercises the payment failure path. */
export async function demoDeclineIntent(intentId: string): Promise<void> {
  const i = await load(intentId);
  if (i && i.status === "requires_payment_method") {
    await save({ ...i, lastErrorCode: "card_declined", lastErrorMessage: "デモ: カードが拒否されました" });
  }
}

export const demoPaymentProvider: PaymentProvider = {
  kind: "demo",
  mode: "demo",
  async ensureCustomer({ userId }) {
    return `demo_cus_${userId.replace(/-/g, "").slice(0, 12)}`;
  },
  async createAuthorization(input) {
    const db = await getDb();
    const existing = await maybeOne<{ data: IntentSnapshot }>(
      db,
      "select data from public.demo_intents where idempotency_key = $1",
      [input.idempotencyKey],
    );
    if (existing) return existing.data;
    const intentId = `demo_pi_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    const preApproved = Boolean(input.paymentMethodId);
    return save(
      {
        intentId,
        status: preApproved ? "requires_capture" : "requires_payment_method",
        amount: input.amount,
        amountCapturable: preApproved ? input.amount : 0,
        amountReceived: 0,
        chargeId: null,
        transferId: null,
        clientSecret: `${intentId}_secret_demo`,
        lastErrorCode: null,
        lastErrorMessage: null,
        metadata: { sessionId: input.sessionId },
      },
      input.idempotencyKey,
    );
  },
  async retrieveIntent(intentId) {
    return mustLoad(intentId);
  },
  async capture(intentId, { amount }) {
    const i = await mustLoad(intentId);
    if (i.status === "succeeded") return i; // idempotent
    if (i.status !== "requires_capture") throw new Error(`demo intent not capturable (${i.status})`);
    if (amount > i.amountCapturable) throw new Error("amount exceeds authorisation");
    const suffix = intentId.slice(8);
    return save({
      ...i,
      status: "succeeded",
      amountReceived: amount,
      amountCapturable: 0,
      chargeId: `demo_ch_${suffix}`,
      transferId: `demo_tr_${suffix}`,
    });
  },
  async cancel(intentId) {
    const i = await mustLoad(intentId);
    if (i.status === "succeeded" || i.status === "canceled") return i;
    return save({ ...i, status: "canceled", amountCapturable: 0 });
  },
  async refund() {
    return { refundId: `demo_re_${randomUUID().replace(/-/g, "").slice(0, 14)}`, status: "succeeded" };
  },
  async reverseTransfer() {
    return { reversalId: `demo_trr_${randomUUID().replace(/-/g, "").slice(0, 14)}` };
  },
  async listCards() {
    return [{ id: "demo_pm_card", brand: "visa", last4: "4242", expMonth: 12, expYear: 2030 }];
  },
  async createSetupIntent() {
    return { clientSecret: "demo_seti_secret" };
  },
  async detachCard() {},
  async createConnectedAccount({ creatorId }) {
    return { accountId: `demo_acct_${creatorId.replace(/-/g, "").slice(0, 12)}` };
  },
  async createOnboardingLink(accountId, returnUrl) {
    return {
      url: `/creator/verification/demo-onboarding?account=${encodeURIComponent(accountId)}&return=${encodeURIComponent(returnUrl)}`,
    };
  },
  async createDashboardLink() {
    return { url: "/creator/payouts?demo_dashboard=1" };
  },
  async retrieveAccount() {
    return { chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true, requirementsDue: [], disabledReason: null };
  },
  async createPayout() {
    const arrival = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    return { payoutId: `demo_po_${randomUUID().replace(/-/g, "").slice(0, 14)}`, status: "processing", arrivalDate: arrival };
  },
  async retrievePayout() {
    return { status: "processing", arrivalDate: null, failureMessage: null };
  },
  async availableBalance() {
    return Number.MAX_SAFE_INTEGER;
  },
  async createTransfer() {
    return { transferId: `demo_tr_${randomUUID().replace(/-/g, "").slice(0, 14)}` };
  },
};

/**
 * PAYMENTS_MODE=mock: simulated payments on a real deployment (development before Stripe is connected).
 * Every authorisation is approved as soon as it is created, so pressing the pay button starts the call
 * at once. Rows are recorded with mode 'demo' and never reach payouts or accounting.
 *
 * Stateless: an intent has no storage of its own; its state is read back from the payments row that
 * carries its id. So no extra table (and no database migration) is needed on the real database.
 */
const MOCK_PREFIX = "mock_pi_";
const CAPTURED = new Set(["captured", "partially_refunded", "refunded", "disputed"]);
const RELEASED = new Set(["canceled", "failed"]);

function mockSnapshot(intentId: string, sessionId: string, amount: number, state: "authorized" | "captured" | "released", received = 0): IntentSnapshot {
  const suffix = intentId.slice(MOCK_PREFIX.length, MOCK_PREFIX.length + 20);
  return {
    intentId,
    status: state === "captured" ? "succeeded" : state === "released" ? "canceled" : "requires_capture",
    amount,
    amountCapturable: state === "authorized" ? amount : 0,
    amountReceived: state === "captured" ? received : 0,
    chargeId: state === "captured" ? `mock_ch_${suffix}` : null,
    transferId: state === "captured" ? `mock_tr_${suffix}` : null,
    clientSecret: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    metadata: { sessionId },
  };
}

async function loadMock(intentId: string): Promise<IntentSnapshot> {
  const db = await getDb();
  const p = await maybeOne<{ call_session_id: string; status: string; authorized_amount: number; captured_amount: number }>(
    db,
    "select call_session_id, status, authorized_amount, captured_amount from public.payments where provider_intent_id = $1",
    [intentId],
  );
  if (!p) throw new Error("mock intent not found");
  const state = CAPTURED.has(p.status) ? "captured" : RELEASED.has(p.status) ? "released" : "authorized";
  return mockSnapshot(intentId, p.call_session_id, p.authorized_amount, state, p.captured_amount);
}

export const mockPaymentProvider: PaymentProvider = {
  ...demoPaymentProvider,
  async createAuthorization(input) {
    // Same session -> same id, so a retried request is idempotent without any stored state.
    return mockSnapshot(`${MOCK_PREFIX}${input.sessionId.replace(/-/g, "")}`, input.sessionId, input.amount, "authorized");
  },
  async retrieveIntent(intentId) {
    return loadMock(intentId);
  },
  async capture(intentId, { amount }) {
    const i = await loadMock(intentId);
    if (i.status === "succeeded") return i; // idempotent
    if (i.status !== "requires_capture") throw new Error(`mock intent not capturable (${i.status})`);
    if (amount > i.amountCapturable) throw new Error("amount exceeds authorisation");
    return mockSnapshot(intentId, i.metadata.sessionId!, i.amount, "captured", amount);
  },
  async cancel(intentId) {
    const i = await loadMock(intentId);
    if (i.status === "succeeded" || i.status === "canceled") return i;
    return mockSnapshot(intentId, i.metadata.sessionId!, i.amount, "released");
  },
  // No pretend saved card on a real site: there is nothing to choose, the pay button settles directly.
  async listCards() {
    return [];
  },
};
