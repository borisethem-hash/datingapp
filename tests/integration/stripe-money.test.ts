import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { createFakeStripe, type FakeStripe } from "../support/fake-stripe";

/**
 * Runs the real services against a Stripe-like provider (mode "test"): destination charges, refunds,
 * transfer reversals, payouts and disputes. The demo provider never refuses anything, so these paths
 * are only exercised here.
 */
const holder: { stripe: FakeStripe } = { stripe: createFakeStripe() };
vi.mock("@/server/providers/payments", async (original) => ({
  ...(await original<typeof import("@/server/providers/payments")>()),
  getPaymentProvider: async () => holder.stripe,
}));

import { getDb, one, maybeOne } from "@/server/db";
import { acceptCall, confirmAuthorization, endCall, recordVoiceEvent, requestCall } from "@/server/services/calls";
import { executePendingReversals, handleStripeEvent, refundPayment, reconcilePayments, settleSessionPayment } from "@/server/services/payments";
import { applyPayoutStatus, reconcilePayouts, releaseHeldEarnings, resolvePayoutManually, runPayouts } from "@/server/services/earnings";
import { balances } from "@/server/services/ledger";
import { invalidateSettingsCache } from "@/server/services/settings";
import { DEMO_ACCOUNTS } from "@/server/demo/seed";
import { demoCreator, earningRow, otherCustomer, paymentRow, sessionRow, setHumanOnline, userByEmail } from "./helpers";

const ago = (s: number) => new Date(Date.now() - s * 1000);
let creator: Awaited<ReturnType<typeof demoCreator>>;
let adminId: string;
let account: string;
let turn = 0;

async function q<T>(text: string, params: (string | number | null)[] = []): Promise<T[]> {
  return (await getDb()).query<T>(text, params);
}

/** One paid call of `minutes` minutes (300 yen / minute, 15 % fee). Returns the session id. */
async function paidCall(minutes: number): Promise<string> {
  const customer = await otherCustomer((turn++ % 8) + 1);
  await setHumanOnline(creator.creatorId);
  const r = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 30, savedCardId: "pm_ok" });
  expect(r.status).toBe("ringing");
  await acceptCall(creator, r.sessionId);
  const start = ago(minutes * 60);
  for (const [role, id, conn] of [["customer", customer.id, "c"], ["creator", creator.id, "k"]] as const) {
    await recordVoiceEvent({ sessionId: r.sessionId, type: "audio_on", identity: `${role}:${id}`, connectionId: conn, occurredAt: start, source: "demo", externalId: `on:${conn}` });
  }
  for (const [role, id, conn] of [["customer", customer.id, "c"], ["creator", creator.id, "k"]] as const) {
    await recordVoiceEvent({ sessionId: r.sessionId, type: "left", identity: `${role}:${id}`, connectionId: conn, occurredAt: new Date(start.getTime() + minutes * 60000 - 1000), source: "demo", externalId: `off:${conn}` });
  }
  await endCall(customer, r.sessionId);
  return r.sessionId;
}

async function release(sessionId: string) {
  await q("update public.earnings set hold_until = now() - interval '1 minute' where call_session_id = $1", [sessionId]);
  await releaseHeldEarnings();
}

const available = async () => (await balances(creator.creatorId, "test")).available;
const total = async () => Object.values(await balances(creator.creatorId, "test")).reduce((a, b) => a + b, 0);

function dispute(id: string, intentId: string, status: string, amount: number): Stripe.Event {
  return {
    id: `evt_${id}_${status}`,
    type: status === "won" || status === "lost" ? "charge.dispute.closed" : "charge.dispute.created",
    data: { object: { id, amount, status, reason: "fraudulent", charge: "ch_x", payment_intent: intentId, evidence_details: { due_by: null } } },
  } as unknown as Stripe.Event;
}

beforeAll(async () => {
  await getDb();
  creator = await demoCreator();
  adminId = (await userByEmail(DEMO_ACCOUNTS.admin)).id;
  account = `acct_test_mii`;
  await q("update public.connected_accounts set provider = 'stripe', mode = 'test', provider_account_id = $2 where creator_id = $1", [creator.creatorId, account]);
  await q("update public.platform_settings set settings = settings || '{\"minPayoutAmount\": 500}'::jsonb where id = 1");
  invalidateSettingsCache();
});

beforeEach(() => {
  holder.stripe.calls.length = 0;
  holder.stripe.failNext.clear();
  holder.stripe.refundStatus = "succeeded";
  holder.stripe.platformFees = 0;
});

describe("カード決済（仮押さえ → 確定）", () => {
  it("実際の通話分だけ確定し、手数料を除いた額が出品者に送金される", async () => {
    const id = await paidCall(10);
    const p = await paymentRow(id);
    expect(p).toMatchObject({ status: "captured", authorized_amount: 9000, captured_amount: 3000 });
    expect(holder.stripe.platformFees).toBe(450);
    expect(holder.stripe.balances.get(account)).toBe(2550);
    expect(await earningRow(id)).toMatchObject({ status: "held", net_amount: 2550, platform_fee: 450 });
  });

  it("保存済みカードが拒否されても、同じ申し込みを別のカードで続けられる", async () => {
    const customer = await otherCustomer(1);
    await setHumanOnline(creator.creatorId);
    const r = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 10, savedCardId: "pm_declined" });
    expect(r).toMatchObject({ status: "requested", clientSecret: "secret" });
    expect(r.message).toContain("承認されませんでした");
    const row = await one<{ provider_intent_id: string }>(await getDb(), "select provider_intent_id from public.payments where call_session_id = $1", [r.sessionId]);
    holder.stripe.authorize(row.provider_intent_id);
    expect((await confirmAuthorization(r.sessionId, "client")).status).toBe("ringing");
    const { cancelCall } = await import("@/server/services/calls");
    await cancelCall(customer, r.sessionId);
    expect((await paymentRow(r.sessionId)).status).toBe("canceled");
  });

  it("確定に失敗した決済は運営に通知され、定期処理で再試行される", async () => {
    holder.stripe.failNext.set("capture", "refused");
    const id = await paidCall(5);
    expect((await paymentRow(id)).status).toBe("capture_failed");
    expect((await sessionRow(id)).status).toBe("completed");
    const alerts = await q("select 1 from public.notifications where user_id = $1 and type = 'staff_alert' and title like '決済の確定に失敗%'", [adminId]);
    expect(alerts.length).toBe(1);
    await q("alter table public.payments disable trigger payments_set_updated_at");
    await q("update public.payments set updated_at = now() - interval '5 minutes' where call_session_id = $1", [id]);
    await q("alter table public.payments enable trigger payments_set_updated_at");
    expect((await reconcilePayments()).retriedCaptures).toBeGreaterThan(0);
    expect((await paymentRow(id)).status).toBe("captured");
    expect(await earningRow(id)).toMatchObject({ status: "held" });
  });

  it("確定の応答が失われても二重に確定されない", async () => {
    holder.stripe.failNext.set("capture", "timeout");
    const id = await paidCall(4);
    expect((await paymentRow(id)).status).toBe("capture_failed");
    await settleSessionPayment(id);
    expect(await paymentRow(id)).toMatchObject({ status: "captured", captured_amount: 1200 });
    expect(holder.stripe.calls.filter((c) => c.name === "capture" && c.key.includes(id)).map((c) => c.key)).toEqual([`capture:${id}:1200`, `capture:${id}:1200`]);
  });
});

describe("返金", () => {
  it("返金の応答が失われても、同じ冪等キーで再実行され二重に返金されない", async () => {
    const id = await paidCall(10);
    const p = await paymentRow(id);
    holder.stripe.failNext.set("refund", "timeout");
    await expect(refundPayment(adminId, p.id, 1000, "テスト")).rejects.toMatchObject({ code: "refund_unknown" });
    expect((await paymentRow(id)).refunded_amount).toBe(0);
    // immediately afterwards the same refund is still considered in flight
    await expect(refundPayment(adminId, p.id, 1000, "テスト")).rejects.toMatchObject({ status: 409 });
    await q("alter table public.refunds disable trigger refunds_set_updated_at");
    await q("update public.refunds set updated_at = now() - interval '5 minutes' where payment_id = $1", [p.id]);
    await q("alter table public.refunds enable trigger refunds_set_updated_at");
    await expect(refundPayment(adminId, p.id, 500, "別の金額")).rejects.toMatchObject({ status: 409 });
    await refundPayment(adminId, p.id, 1000, "テスト");
    expect((await paymentRow(id)).refunded_amount).toBe(1000);
    const keys = new Set(holder.stripe.calls.filter((c) => c.name === "refund").map((c) => c.key));
    expect(keys.size).toBe(1);
    const rows = await q<{ status: string }>("select status from public.refunds where payment_id = $1", [p.id]);
    expect(rows).toEqual([{ status: "succeeded" }]);
  });

  it("拒否された返金は失敗として記録され、やり直せる", async () => {
    const id = await paidCall(6);
    const p = await paymentRow(id);
    holder.stripe.failNext.set("refund", "refused");
    await expect(refundPayment(adminId, p.id, 600, "テスト")).rejects.toMatchObject({ code: "refund_failed" });
    await refundPayment(adminId, p.id, 600, "再実行");
    expect(await paymentRow(id)).toMatchObject({ refunded_amount: 600, status: "partially_refunded" });
  });

  it("出品者の残高が不足して回収できなくても、購入者への返金は成立し、回収は後で再試行される", async () => {
    const id = await paidCall(10);
    const p = await paymentRow(id);
    const funds = holder.stripe.balances.get(account)!;
    holder.stripe.balances.set(account, 0);
    await refundPayment(adminId, p.id, 3000, "全額返金");
    expect(await paymentRow(id)).toMatchObject({ refunded_amount: 3000, status: "refunded" });
    expect(await earningRow(id)).toMatchObject({ reversed_amount: 2550, status: "reversed" });
    const pending = async () => one<{ pending_reversal: number; reversed_amount: number; status: string }>(await getDb(), "select pending_reversal, reversed_amount, status from public.transfers where payment_id = $1", [p.id]);
    expect(await pending()).toMatchObject({ pending_reversal: 2550, reversed_amount: 0 });
    holder.stripe.balances.set(account, funds);
    expect(await executePendingReversals()).toBe(1);
    expect(await pending()).toMatchObject({ pending_reversal: 0, reversed_amount: 2550, status: "reversed" });
    expect(holder.stripe.balances.get(account)).toBe(funds - 2550);
    expect(await executePendingReversals()).toBe(0);
  });

  it("後日カード会社に拒否された返金は取り消され、再度返金できる", async () => {
    const id = await paidCall(4);
    const p = await paymentRow(id);
    holder.stripe.refundStatus = "pending";
    await refundPayment(adminId, p.id, 1200, "テスト");
    const r = await one<{ provider_refund_id: string; status: string }>(await getDb(), "select provider_refund_id, status from public.refunds where payment_id = $1", [p.id]);
    expect(r.status).toBe("pending");
    const event = { id: "evt_rf", type: "refund.failed", data: { object: { id: r.provider_refund_id, status: "failed" } } } as unknown as Stripe.Event;
    await handleStripeEvent(event);
    await handleStripeEvent(event); // duplicate delivery
    expect(await paymentRow(id)).toMatchObject({ refunded_amount: 0, status: "captured" });
    holder.stripe.refundStatus = "succeeded";
    await refundPayment(adminId, p.id, 1200, "再返金");
    expect(await paymentRow(id)).toMatchObject({ refunded_amount: 1200, status: "refunded" });
    // the creator share was reversed exactly once
    expect((await earningRow(id))?.reversed_amount).toBe(1020);
  });
});

describe("報酬分配（出金）", () => {
  it("確定した報酬が口座へ送金され、着金で支払済みになる", async () => {
    await q("update public.earnings set hold_until = now() - interval '1 minute' where creator_id = $1 and mode = 'test' and status = 'held'", [creator.creatorId]);
    await releaseHeldEarnings();
    const amount = await available();
    expect(amount).toBeGreaterThan(0);
    const before = holder.stripe.balances.get(account)!;
    expect(await runPayouts()).toMatchObject({ created: 1, failed: 0 });
    expect(await available()).toBe(0);
    expect(holder.stripe.balances.get(account)).toBe(before - amount);
    const po = await one<{ provider_payout_id: string; amount: number }>(await getDb(), "select provider_payout_id, amount from public.payouts where mode = 'test' order by created_at desc limit 1");
    expect(po.amount).toBe(amount);
    await applyPayoutStatus(po.provider_payout_id, "paid", null);
    await applyPayoutStatus(po.provider_payout_id, "paid", null);
    expect((await balances(creator.creatorId, "test")).processing).toBe(0);
  });

  it("カード売上が入金されるまでは出金せず、失敗としても扱わない", async () => {
    const id = await paidCall(10);
    await release(id);
    const funds = holder.stripe.balances.get(account)!;
    holder.stripe.balances.set(account, 0);
    expect(await runPayouts()).toMatchObject({ created: 0, failed: 0, waitingForFunds: 1 });
    expect(await earningRow(id)).toMatchObject({ status: "available" });
    holder.stripe.balances.set(account, funds);
  });

  it("支払い済みの報酬への返金は、次の出金から正確に差し引かれる", async () => {
    expect(await runPayouts()).toMatchObject({ created: 1 });
    const po = await one<{ provider_payout_id: string }>(await getDb(), "select provider_payout_id from public.payouts where mode = 'test' and status = 'processing'");
    await applyPayoutStatus(po.provider_payout_id, "paid", null);
    const paid = await one<{ call_session_id: string; payment_id: string }>(await getDb(), "select call_session_id, payment_id from public.earnings where mode = 'test' and status = 'paid' and net_amount = 2550 and reversed_amount = 0 order by created_at desc limit 1");
    holder.stripe.balances.set(account, 0); // everything was paid out
    await refundPayment(adminId, paid.payment_id, 1000, "支払い後の返金");
    expect(await available()).toBe(-850);
    expect(await earningRow(paid.call_session_id)).toMatchObject({ status: "paid", reversed_amount: 850 });

    const next = await paidCall(10);
    await release(next);
    expect(await available()).toBe(2550 - 850);
    await executePendingReversals(); // the money is there now: pulled back from the connected account
    expect(await runPayouts()).toMatchObject({ created: 1 });
    const last = await one<{ amount: number; provider_payout_id: string }>(await getDb(), "select amount, provider_payout_id from public.payouts where mode = 'test' and status = 'processing'");
    expect(last.amount).toBe(1700);
    expect(await available()).toBe(0);
    expect(holder.stripe.balances.get(account)).toBe(0);
    await applyPayoutStatus(last.provider_payout_id, "paid", null);
    expect(await earningRow(next)).toMatchObject({ status: "paid" });
  });

  it("応答が失われた出金は失敗にせず、同じ冪等キーで照合する（二重送金の防止）", async () => {
    const id = await paidCall(10);
    await release(id);
    holder.stripe.failNext.set("payout", "timeout");
    expect(await runPayouts()).toMatchObject({ created: 0, failed: 1 });
    expect(await earningRow(id)).toMatchObject({ status: "processing" });
    expect(await runPayouts()).toMatchObject({ created: 0 }); // nothing left to pay out
    await q("update public.payouts set created_at = now() - interval '10 minutes' where provider_payout_id is null");
    expect(await reconcilePayouts()).toMatchObject({ resent: 1 });
    expect(holder.stripe.calls.filter((c) => c.name === "payout").length).toBe(2);
    expect(new Set(holder.stripe.calls.filter((c) => c.name === "payout").map((c) => c.key)).size).toBe(1);
    const po = await one<{ provider_payout_id: string; status: string }>(await getDb(), "select provider_payout_id, status from public.payouts where mode = 'test' and status = 'processing'");
    expect(po.provider_payout_id).toBeTruthy();
    // lost webhook: the status is read from the provider
    holder.stripe.payoutStates.set(po.provider_payout_id, "paid");
    await q("alter table public.payouts disable trigger payouts_set_updated_at");
    await q("update public.payouts set updated_at = now() - interval '7 hours' where provider_payout_id = $1", [po.provider_payout_id]);
    await q("alter table public.payouts enable trigger payouts_set_updated_at");
    await reconcilePayouts();
    expect(await earningRow(id)).toMatchObject({ status: "paid" });
  });

  it("24時間以内に結果が分からない出金は自動で再送せず、運営の確認を求める", async () => {
    const id = await paidCall(10);
    await release(id);
    holder.stripe.failNext.set("payout", "timeout");
    await runPayouts();
    await q("update public.payouts set created_at = now() - interval '30 hours' where provider_payout_id is null and status = 'processing'");
    expect(await reconcilePayouts()).toMatchObject({ resent: 0, needsReview: 1 });
    const po = await one<{ id: string }>(await getDb(), "select id from public.payouts where provider_payout_id is null and status = 'processing'");
    await resolvePayoutManually(adminId, po.id, "paid");
    expect(await earningRow(id)).toMatchObject({ status: "paid" });
    await expect(resolvePayoutManually(adminId, po.id, "failed")).rejects.toMatchObject({ status: 409 });
  });

  it("拒否された出金は出金可能に戻り、次回やり直される", async () => {
    const id = await paidCall(10);
    await release(id);
    holder.stripe.failNext.set("payout", "refused");
    expect(await runPayouts()).toMatchObject({ created: 0, failed: 1 });
    expect(await earningRow(id)).toMatchObject({ status: "available" });
    expect(await runPayouts()).toMatchObject({ created: 1 });
    const po = await one<{ provider_payout_id: string }>(await getDb(), "select provider_payout_id from public.payouts where mode = 'test' and status = 'processing'");
    await applyPayoutStatus(po.provider_payout_id, "paid", null);
  });
});

describe("チャージバック", () => {
  it("申請で報酬を保留し、勝訴すると自動で復元・再送金する", async () => {
    const id = await paidCall(10);
    const p = await one<{ id: string; provider_intent_id: string }>(await getDb(), "select id, provider_intent_id from public.payments where call_session_id = $1", [id]);
    const funds = holder.stripe.balances.get(account)!;
    await handleStripeEvent(dispute("dp_1", p.provider_intent_id, "needs_response", 3000));
    await handleStripeEvent(dispute("dp_1", p.provider_intent_id, "needs_response", 3000));
    expect((await paymentRow(id)).status).toBe("disputed");
    expect(await earningRow(id)).toMatchObject({ status: "reversed", reversed_amount: 2550 });
    expect(holder.stripe.balances.get(account)).toBe(funds - 2550);
    await handleStripeEvent(dispute("dp_1", p.provider_intent_id, "won", 3000));
    await handleStripeEvent(dispute("dp_1", p.provider_intent_id, "won", 3000));
    expect((await paymentRow(id)).status).toBe("captured");
    expect(await earningRow(id)).toMatchObject({ status: "held", reversed_amount: 0 });
    expect(holder.stripe.balances.get(account)).toBe(funds);
    expect(holder.stripe.calls.filter((c) => c.name === "transfer").length).toBe(1);
    const alerts = await q("select 1 from public.notifications where user_id = $1 and type = 'staff_alert' and title like 'チャージバック%'", [adminId]);
    expect(alerts.length).toBe(2); // opened + won, once each
  });

  it("照会（warning）の段階では資金を動かさない", async () => {
    const id = await paidCall(5);
    const p = await one<{ provider_intent_id: string }>(await getDb(), "select provider_intent_id from public.payments where call_session_id = $1", [id]);
    await handleStripeEvent(dispute("dp_2", p.provider_intent_id, "warning_needs_response", 1500));
    expect((await paymentRow(id)).status).toBe("captured");
    expect(await earningRow(id)).toMatchObject({ status: "held", reversed_amount: 0 });
  });

  it("回収前に勝訴した場合は、回収を取り消すだけで再送金しない", async () => {
    const id = await paidCall(5);
    const p = await one<{ id: string; provider_intent_id: string }>(await getDb(), "select id, provider_intent_id from public.payments where call_session_id = $1", [id]);
    holder.stripe.balances.set(account, 0);
    await handleStripeEvent(dispute("dp_3", p.provider_intent_id, "needs_response", 1500));
    await handleStripeEvent(dispute("dp_3", p.provider_intent_id, "won", 1500));
    expect(holder.stripe.calls.filter((c) => c.name === "transfer").length).toBe(0);
    expect(await maybeOne(await getDb(), "select 1 from public.transfers where payment_id = $1 and pending_reversal > 0", [p.id])).toBeNull();
    expect(await earningRow(id)).toMatchObject({ status: "held", reversed_amount: 0 });
  });
});

describe("台帳の整合性", () => {
  it("すべての残高の合計は、発生した報酬の合計と常に一致する", async () => {
    const net = await one<{ total: number }>(await getDb(), "select coalesce(sum(net_amount), 0)::float8 as total from public.earnings where creator_id = $1 and mode = 'test'", [creator.creatorId]);
    expect(await total()).toBe(net.total);
  });
});
