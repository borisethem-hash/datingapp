import type { IntentSnapshot, PaymentProvider, PayoutState } from "@/server/providers/payments/types";

/**
 * Stateful in-memory stand-in for the Stripe adapter (kind "stripe", mode "test"). It enforces the rules
 * that matter for money: idempotency keys, capture limits, and that a transfer can only be reversed while
 * the connected account still holds the funds.
 */
class ProviderError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
  ) {
    super(message);
  }
}

export interface FakeStripe extends PaymentProvider {
  balances: Map<string, number>;
  calls: { name: string; key: string; amount: number }[];
  /** Next call of this operation fails: "timeout" = outcome unknown (but executed), "refused" = 4xx. */
  failNext: Map<string, "timeout" | "refused">;
  refundStatus: "succeeded" | "pending";
  authorize(intentId: string): void;
  payoutStates: Map<string, PayoutState["status"]>;
  platformFees: number;
  setAccount(id: string, s: Partial<{ chargesEnabled: boolean; payoutsEnabled: boolean; detailsSubmitted: boolean; requirementsDue: string[]; disabledReason: string | null }>): void;
}

export function createFakeStripe(): FakeStripe {
  const intents = new Map<string, IntentSnapshot & { account: string | null; transferred: number }>();
  const transfers = new Map<string, { account: string; amount: number; reversed: number }>();
  const done = new Map<string, unknown>();
  const balances = new Map<string, number>();
  const calls: FakeStripe["calls"] = [];
  const failNext: FakeStripe["failNext"] = new Map();
  const payoutStates: FakeStripe["payoutStates"] = new Map();
  const accounts = new Map<string, { chargesEnabled: boolean; payoutsEnabled: boolean; detailsSubmitted: boolean; requirementsDue: string[]; disabledReason: string | null }>();
  let n = 0;
  const id = (p: string) => `${p}_${++n}`;

  /** Runs fn once per idempotency key, like Stripe does. */
  async function once<T>(name: string, key: string, amount: number, fn: () => T): Promise<T> {
    calls.push({ name, key, amount });
    const mode = failNext.get(name);
    if (mode === "refused") {
      failNext.delete(name);
      throw new ProviderError(`${name} refused`, 400);
    }
    if (!done.has(key)) done.set(key, fn());
    if (mode === "timeout") {
      failNext.delete(name);
      throw new ProviderError("socket timeout");
    }
    return done.get(key) as T;
  }

  const p: FakeStripe = {
    kind: "stripe",
    mode: "test",
    balances,
    calls,
    failNext,
    payoutStates,
    refundStatus: "succeeded",
    platformFees: 0,
    setAccount(account, s) {
      const cur = accounts.get(account) ?? { chargesEnabled: false, payoutsEnabled: false, detailsSubmitted: false, requirementsDue: [], disabledReason: null };
      accounts.set(account, { ...cur, ...s });
    },
    authorize(intentId) {
      const i = intents.get(intentId)!;
      i.status = "requires_capture";
      i.amountCapturable = i.amount;
    },
    async ensureCustomer({ userId, existing }) {
      return existing ?? `cus_${userId.slice(0, 8)}`;
    },
    async createAuthorization(input) {
      return once("authorize", input.idempotencyKey, input.amount, () => {
        const declined = input.paymentMethodId === "pm_declined";
        const approved = Boolean(input.paymentMethodId) && !declined;
        const i = {
          intentId: id("pi"),
          status: approved ? "requires_capture" : "requires_payment_method",
          amount: input.amount,
          amountCapturable: approved ? input.amount : 0,
          amountReceived: 0,
          chargeId: null,
          transferId: null,
          clientSecret: "secret",
          lastErrorCode: declined ? "card_declined" : null,
          lastErrorMessage: declined ? "declined" : null,
          metadata: { sessionId: input.sessionId },
          account: input.connectedAccountId,
          transferred: 0,
        } as IntentSnapshot & { account: string | null; transferred: number };
        intents.set(i.intentId, i);
        return i;
      });
    },
    async retrieveIntent(intentId) {
      return intents.get(intentId)!;
    },
    async capture(intentId, { amount, applicationFeeAmount, idempotencyKey }) {
      return once("capture", idempotencyKey, amount, () => {
        const i = intents.get(intentId)!;
        if (i.status !== "requires_capture") throw new ProviderError(`not capturable: ${i.status}`, 400);
        if (amount > i.amountCapturable) throw new ProviderError("amount_too_large", 400);
        const t = id("tr");
        const net = amount - (applicationFeeAmount ?? 0);
        transfers.set(t, { account: i.account!, amount: net, reversed: 0 });
        balances.set(i.account!, (balances.get(i.account!) ?? 0) + net);
        p.platformFees += applicationFeeAmount ?? 0;
        Object.assign(i, { status: "succeeded", amountReceived: amount, amountCapturable: 0, chargeId: id("ch"), transferId: t });
        return i;
      });
    },
    async cancel(intentId) {
      const i = intents.get(intentId)!;
      if (i.status !== "succeeded") i.status = "canceled";
      return i;
    },
    async refund({ amount, idempotencyKey }) {
      return once("refund", idempotencyKey, amount, () => ({ refundId: id("re"), status: p.refundStatus }));
    },
    async reverseTransfer({ transferId, amount, idempotencyKey }) {
      return once("reverse", idempotencyKey, amount, () => {
        const t = transfers.get(transferId)!;
        const have = balances.get(t.account) ?? 0;
        if (have < amount) throw new ProviderError("balance_insufficient", 400);
        if (t.reversed + amount > t.amount) throw new ProviderError("reversal exceeds transfer", 400);
        balances.set(t.account, have - amount);
        t.reversed += amount;
        return { reversalId: id("trr") };
      });
    },
    async listCards() {
      return [];
    },
    async createSetupIntent() {
      return { clientSecret: "seti" };
    },
    async detachCard() {},
    async createConnectedAccount({ creatorId }) {
      return { accountId: `acct_${creatorId.slice(0, 8)}` };
    },
    async createOnboardingLink() {
      return { url: "https://connect.example/onboard" };
    },
    async createDashboardLink() {
      return { url: "https://connect.example/dashboard" };
    },
    async retrieveAccount(account) {
      return accounts.get(account) ?? { chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true, requirementsDue: [], disabledReason: null };
    },
    async createPayout({ accountId, amount, idempotencyKey }) {
      return once("payout", idempotencyKey, amount, () => {
        const have = balances.get(accountId) ?? 0;
        if (have < amount) throw new ProviderError("balance_insufficient", 400);
        balances.set(accountId, have - amount);
        const payoutId = id("po");
        payoutStates.set(payoutId, "processing");
        return { payoutId, status: "processing" as const, arrivalDate: "2026-12-10" };
      });
    },
    async retrievePayout(_account, payoutId) {
      return { status: payoutStates.get(payoutId) ?? "processing", arrivalDate: null, failureMessage: null };
    },
    async availableBalance(accountId) {
      return balances.get(accountId) ?? 0;
    },
    async createTransfer({ accountId, amount, idempotencyKey }) {
      return once("transfer", idempotencyKey, amount, () => {
        balances.set(accountId, (balances.get(accountId) ?? 0) + amount);
        return { transferId: id("tr") };
      });
    },
  };
  return p;
}
