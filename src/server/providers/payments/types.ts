/**
 * Payment provider port. Business logic depends only on this interface, so the payment processor
 * can be replaced (Stripe today; a domestic PSP later) without touching call / earnings code.
 */
export type IntentStatus =
  | "requires_payment_method"
  | "requires_confirmation"
  | "requires_action"
  | "processing"
  | "requires_capture"
  | "succeeded"
  | "canceled";

export interface IntentSnapshot {
  intentId: string;
  status: IntentStatus;
  amount: number;
  amountCapturable: number;
  amountReceived: number;
  chargeId: string | null;
  transferId: string | null;
  clientSecret: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  metadata: Record<string, string>;
}

export interface AuthorizeInput {
  amount: number;
  customerRef: string | null;
  connectedAccountId: string | null;
  sessionId: string;
  description: string;
  idempotencyKey: string;
  /** Saved card to charge on-session (3-D Secure may still be required). */
  paymentMethodId?: string | null;
  saveCard?: boolean;
  returnUrl: string;
}

export interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
}

export interface ConnectedAccountState {
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirementsDue: string[];
  disabledReason: string | null;
}

export interface PayoutState {
  status: "processing" | "paid" | "failed";
  arrivalDate: string | null;
  failureMessage: string | null;
}

export interface PaymentProvider {
  readonly kind: "stripe" | "demo";
  readonly mode: "demo" | "test" | "live";
  ensureCustomer(input: { userId: string; email: string | null; existing: string | null }): Promise<string | null>;
  createAuthorization(input: AuthorizeInput): Promise<IntentSnapshot>;
  retrieveIntent(intentId: string): Promise<IntentSnapshot>;
  capture(intentId: string, input: { amount: number; applicationFeeAmount: number | null; idempotencyKey: string }): Promise<IntentSnapshot>;
  cancel(intentId: string, idempotencyKey: string): Promise<IntentSnapshot>;
  refund(input: { intentId: string; amount: number; idempotencyKey: string; metadata: Record<string, string> }): Promise<{ refundId: string; status: "pending" | "succeeded" | "failed" | "canceled" }>;
  reverseTransfer(input: { transferId: string; amount: number; idempotencyKey: string }): Promise<{ reversalId: string }>;
  listCards(customerRef: string): Promise<SavedCard[]>;
  createSetupIntent(customerRef: string): Promise<{ clientSecret: string }>;
  detachCard(customerRef: string, paymentMethodId: string): Promise<void>;
  createConnectedAccount(input: { email: string | null; creatorId: string; idempotencyKey: string }): Promise<{ accountId: string }>;
  createOnboardingLink(accountId: string, returnUrl: string, refreshUrl: string): Promise<{ url: string }>;
  createDashboardLink(accountId: string): Promise<{ url: string }>;
  retrieveAccount(accountId: string): Promise<ConnectedAccountState>;
  createPayout(input: { accountId: string; amount: number; idempotencyKey: string; metadata: Record<string, string> }): Promise<{ payoutId: string; status: "processing" | "paid" | "failed"; arrivalDate: string | null }>;
  retrievePayout(accountId: string, payoutId: string): Promise<PayoutState>;
  /** Funds the connected account could pay out right now (integer yen). */
  availableBalance(accountId: string): Promise<number>;
  /** Sends platform funds to a connected account (e.g. a dispute that was won after its share had been pulled back). */
  createTransfer(input: { accountId: string; amount: number; idempotencyKey: string; metadata: Record<string, string> }): Promise<{ transferId: string }>;
}
