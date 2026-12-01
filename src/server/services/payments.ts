import "server-only";
import type Stripe from "stripe";
import { getDb, jsonParam, maybeOne, one, type Queryable } from "@/server/db";
import { Errors } from "@/server/errors";
import { holdUntil } from "@/domain/payout";
import { splitRefund } from "@/domain/fees";
import { jstDateString } from "@/domain/time";
import { getPaymentProvider, isDefinitiveProviderError, type IntentSnapshot } from "@/server/providers/payments";
import { move, reversalBucket } from "./ledger";
import { notify, notifyStaff } from "./notifications";
import { audit } from "./audit";
import { recordAnalytics } from "./analytics";
import { assertTransition, type CallStatus } from "@/domain/call-state";
import { cancelIntentQuietly } from "./calls";

interface PaymentRow {
  id: string;
  call_session_id: string;
  customer_id: string;
  creator_id: string;
  provider: "stripe" | "demo";
  mode: "demo" | "test" | "live";
  provider_intent_id: string | null;
  provider_charge_id: string | null;
  status: string;
  authorized_amount: number;
  captured_amount: number;
  refunded_amount: number;
  application_fee_amount: number | null;
  receipt_number: string | null;
  created_at: Date;
}

function receiptNumber(paymentId: string, at: Date): string {
  return `TR-${jstDateString(at).replace(/-/g, "")}-${paymentId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

async function completeSession(q: Queryable, sessionId: string): Promise<void> {
  const s = await one<{ status: CallStatus }>(q, "select status from public.call_sessions where id = $1 for update", [sessionId]);
  if (s.status !== "ending") return;
  assertTransition("ending", "completed");
  await q.query("update public.call_sessions set status = 'completed' where id = $1", [sessionId]);
  await q.query(
    `insert into public.call_events (session_id, event_type, occurred_at, source, payload)
     values ($1, 'status_changed', now(), 'server', '{"from":"ending","to":"completed"}'::jsonb)`,
    [sessionId],
  );
}

/**
 * Captures exactly the final amount (never more than authorised) or releases the authorisation.
 * Idempotent: safe to call again from the reconcile job after a failure.
 */
export async function settleSessionPayment(sessionId: string): Promise<void> {
  const db = await getDb();
  const s = await one<{ final_amount: number | null; creator_earning: number | null; status: CallStatus; customer_id: string; creator_user_id: string; billed_minutes: number | null }>(
    db,
    "select final_amount, creator_earning, status, customer_id, creator_user_id, billed_minutes from public.call_sessions where id = $1",
    [sessionId],
  );
  const p = await one<PaymentRow>(db, "select * from public.payments where call_session_id = $1", [sessionId]);
  const amount = s.final_amount ?? 0;
  const provider = await getPaymentProvider();

  if (amount === 0) {
    await cancelIntentQuietly(sessionId);
    await db.tx(async (q) => completeSession(q, sessionId));
    return;
  }
  if (p.status === "captured" || p.status === "refunded" || p.status === "partially_refunded" || p.status === "disputed") {
    await db.tx(async (q) => completeSession(q, sessionId));
    return;
  }
  if (!p.provider_intent_id) throw new Error("payment has no intent");
  try {
    const intent = await provider.capture(p.provider_intent_id, {
      amount,
      applicationFeeAmount: provider.kind === "stripe" ? amount - (s.creator_earning ?? 0) : null,
      idempotencyKey: `capture:${sessionId}:${amount}`,
    });
    if (intent.status === "succeeded") {
      await confirmCapture(sessionId, intent);
      return;
    }
    throw new Error(`unexpected intent status after capture: ${intent.status}`);
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 300) : "capture failed";
    await db.tx(async (q) => {
      await q.query(
        "update public.payments set status = 'capture_failed', failure_message = $2 where id = $1 and status not in ('captured','refunded','partially_refunded','disputed')",
        [p.id, message],
      );
      await q.query(
        "insert into public.payment_events (payment_id, event_type, amount, payload) values ($1, 'capture_failed', $2, $3::jsonb)",
        [p.id, amount, jsonParam({ message })],
      );
      await completeSession(q, sessionId);
    });
    console.error("[payments] capture failed; will retry in reconcile job", sessionId);
    if (p.status !== "capture_failed") {
      await notifyStaff({
        title: "決済の確定に失敗しました",
        body: `自動で再試行します。通話ID: ${sessionId}\n${message}`,
        link: "/admin/payments?status=capture_failed",
        adminOnly: true,
      });
    }
  }
}

/** Server-confirmed successful capture -> payment captured, earning held, ledger pending->held. */
export async function confirmCapture(sessionId: string, intent: IntentSnapshot): Promise<void> {
  const db = await getDb();
  const done = await db.tx(async (q) => {
    const p = await one<PaymentRow>(q, "select * from public.payments where call_session_id = $1 for update", [sessionId]);
    if (p.status === "captured" || p.status === "refunded" || p.status === "partially_refunded" || p.status === "disputed") {
      await completeSession(q, sessionId);
      return null;
    }
    const s = await one<{ final_amount: number; hold_days: number; billable_seconds: number; creator_id: string; customer_id: string; creator_user_id: string; creator_earning: number }>(
      q,
      "select final_amount, hold_days, billable_seconds, creator_id, customer_id, creator_user_id, creator_earning from public.call_sessions where id = $1",
      [sessionId],
    );
    if (intent.amountReceived !== s.final_amount) {
      throw new Error(`captured amount mismatch: ${intent.amountReceived} != ${s.final_amount}`);
    }
    const now = new Date();
    await q.query(
      `update public.payments set status = 'captured', captured_amount = $2, provider_charge_id = $3, application_fee_amount = $4,
              captured_at = now(), receipt_number = coalesce(receipt_number, $5), failure_message = null
       where id = $1`,
      [p.id, intent.amountReceived, intent.chargeId, s.final_amount - s.creator_earning, receiptNumber(p.id, now)],
    );
    await q.query(
      `insert into public.payment_events (payment_id, event_type, provider_event_id, amount)
       values ($1, 'captured', $2, $3) on conflict do nothing`,
      [p.id, `captured:${intent.intentId}`, intent.amountReceived],
    );
    const earning = await maybeOne<{ id: string; net_amount: number; status: string }>(
      q,
      "select id, net_amount, status from public.earnings where call_session_id = $1 for update",
      [sessionId],
    );
    if (earning && earning.status === "pending") {
      const until = holdUntil(now, s.hold_days);
      await q.query("update public.earnings set status = 'held', hold_until = $2::timestamptz where id = $1", [earning.id, until.toISOString()]);
      await move(q, {
        creatorId: s.creator_id,
        mode: p.mode,
        entryType: "payment_confirmed",
        from: "pending",
        to: "held",
        amount: earning.net_amount,
        earningId: earning.id,
        idempotencyKey: `confirm:${earning.id}`,
        memo: "決済確定",
      });
      if (intent.transferId) {
        await q.query(
          `insert into public.transfers (earning_id, payment_id, creator_id, provider_transfer_id, amount, mode)
           values ($1, $2, $3, $4, $5, $6) on conflict (provider_transfer_id) do nothing`,
          [earning.id, p.id, s.creator_id, intent.transferId, earning.net_amount, p.mode],
        );
      }
    }
    await q.query(
      `update public.creator_profiles set call_count = call_count + 1, total_call_seconds = total_call_seconds + $2, last_active_at = now()
       where id = $1`,
      [s.creator_id, s.billable_seconds],
    );
    await completeSession(q, sessionId);
    return s;
  });
  if (!done) return;
  await notify({
    userId: done.customer_id,
    type: "payment_succeeded",
    title: "通話料金の決済が完了しました",
    body: `お支払い金額 ${done.final_amount.toLocaleString("ja-JP")}円（税込）。未使用分の支払承認は解放されます。`,
    link: `/call/${sessionId}/summary`,
  });
  await notify({
    userId: done.creator_user_id,
    type: "call_ended",
    title: "通話が完了しました",
    body: `報酬 ${done.creator_earning.toLocaleString("ja-JP")}円（保留期間後に支払可能になります）`,
    link: "/creator/earnings",
  });
  await recordAnalytics({ eventType: "call_completed", creatorId: done.creator_id, userId: done.customer_id });
}

// ---------------------------------------------------------------------------
// Transfer reversals (pulling the creator's share back from their connected account)
// ---------------------------------------------------------------------------
/** Queues the creator share of a refund / dispute. Executed right after the transaction, retried by the job. */
async function queueReversal(q: Queryable, paymentId: string, amount: number): Promise<void> {
  await q.query(
    `update public.transfers set pending_reversal = pending_reversal + $2
     where payment_id = $1 and kind = 'charge' and provider_transfer_id is not null`,
    [paymentId, amount],
  );
}

/**
 * Executes queued reversals. A reversal may be refused while the connected account has no balance
 * (already paid out): it stays queued and is retried, while the ledger already treats the amount as a
 * debt of the creator. A refund to the customer therefore never depends on it.
 */
export async function executePendingReversals(paymentId?: string): Promise<number> {
  const db = await getDb();
  const provider = await getPaymentProvider();
  const rows = await db.query<{ id: string }>(
    `select id from public.transfers where pending_reversal > 0 and mode = $1 and ($2::uuid is null or payment_id = $2::uuid)
     order by updated_at limit 50`,
    [provider.mode, paymentId ?? null],
  );
  let done = 0;
  for (const row of rows) {
    try {
      const executed = await db.tx(async (q) => {
        const t = await maybeOne<{ id: string; provider_transfer_id: string; amount: number; pending_reversal: number; reversed_amount: number }>(
          q,
          "select id, provider_transfer_id, amount, pending_reversal, reversed_amount from public.transfers where id = $1 and pending_reversal > 0 for update",
          [row.id],
        );
        if (!t) return false;
        await provider.reverseTransfer({
          transferId: t.provider_transfer_id,
          amount: t.pending_reversal,
          idempotencyKey: `reversal:${t.id}:${t.reversed_amount}:${t.pending_reversal}`,
        });
        await q.query(
          `update public.transfers set reversed_amount = reversed_amount + $2, pending_reversal = 0,
                  status = case when reversed_amount + $2 >= amount then 'reversed' else 'partially_reversed' end
           where id = $1`,
          [t.id, t.pending_reversal],
        );
        return true;
      });
      if (executed) done++;
    } catch (e) {
      // Touch the row so that one stuck reversal cannot starve the others.
      await db.query("update public.transfers set updated_at = now() where id = $1", [row.id]);
      console.warn("[payments] transfer reversal postponed", row.id, e instanceof Error ? e.message : "unknown");
    }
  }
  return done;
}

/** Cron step. */
export async function retryPendingReversals(): Promise<number> {
  return executePendingReversals();
}

// ---------------------------------------------------------------------------
// Refunds (admin)
// ---------------------------------------------------------------------------
export async function refundPayment(actorId: string, paymentId: string, amount: number, reason: string, ipHash?: string): Promise<{ refundId: string }> {
  if (!Number.isInteger(amount) || amount <= 0) throw Errors.invalid("返金額は1円以上の整数で入力してください");
  if (!reason.trim()) throw Errors.invalid("返金理由を入力してください");
  const db = await getDb();
  const provider = await getPaymentProvider();

  // Reserve the refund under the payment lock, so two operators can never refund the same amount twice.
  const reserved = await db.tx(async (q) => {
    const p = await maybeOne<PaymentRow>(q, "select * from public.payments where id = $1 for update", [paymentId]);
    if (!p) throw Errors.notFound("決済が見つかりません");
    if (p.mode !== provider.mode) throw Errors.conflict("この決済は現在の決済モードでは返金できません");
    if (!["captured", "partially_refunded"].includes(p.status)) throw Errors.conflict("確定済みの決済のみ返金できます");
    if (amount > p.captured_amount - p.refunded_amount) throw Errors.invalid("返金可能額を超えています");
    const open = await maybeOne<{ id: string; amount: number; creator_reversal_amount: number; idempotency_key: string; fresh: boolean }>(
      q,
      `select id, amount, creator_reversal_amount, idempotency_key, updated_at > now() - interval '2 minutes' as fresh
       from public.refunds where payment_id = $1 and status = 'pending' and provider_refund_id is null order by created_at limit 1`,
      [paymentId],
    );
    if (open) {
      // An earlier attempt ended without an answer from the provider: repeat exactly that request.
      if (open.fresh) throw Errors.conflict("この決済の返金処理が実行中です。しばらくしてから画面を更新してください");
      if (open.amount !== amount) {
        throw Errors.conflict(`結果が未確認の返金（${open.amount.toLocaleString("ja-JP")}円）があります。先に同じ金額で再実行してください`);
      }
      await q.query("update public.refunds set requested_by = $2, reason = $3 where id = $1", [open.id, actorId, reason.slice(0, 500)]);
      return { rowId: open.id, key: open.idempotency_key, creatorReversal: open.creator_reversal_amount, payment: p };
    }
    const earning = await maybeOne<{ net_amount: number; reversed_amount: number }>(
      q,
      "select net_amount, reversed_amount from public.earnings where payment_id = $1",
      [paymentId],
    );
    const split = splitRefund({
      gross: p.captured_amount,
      creatorNet: earning?.net_amount ?? 0,
      alreadyRefunded: p.refunded_amount,
      alreadyReversed: earning?.reversed_amount ?? 0,
      refund: amount,
    });
    const n = await one<{ n: number }>(q, "select count(*)::int as n from public.refunds where payment_id = $1", [paymentId]);
    const key = `refund:${paymentId}:${n.n}`;
    const row = await one<{ id: string }>(
      q,
      `insert into public.refunds (payment_id, amount, creator_reversal_amount, platform_fee_refund, reason, status, requested_by, idempotency_key)
       values ($1, $2, $3, $4, $5, 'pending', $6, $7) returning id`,
      [paymentId, amount, split.creatorReversal, split.platformFeeRefund, reason.slice(0, 500), actorId, key],
    );
    return { rowId: row.id, key, creatorReversal: split.creatorReversal, payment: p };
  });
  const { rowId, key, creatorReversal, payment: p } = reserved;

  let refund: { refundId: string; status: "pending" | "succeeded" | "failed" | "canceled" };
  try {
    refund = await provider.refund({ intentId: p.provider_intent_id!, amount, idempotencyKey: key, metadata: { refundRowId: rowId, paymentId } });
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 300) : "refund failed";
    if (isDefinitiveProviderError(e)) {
      await db.query("update public.refunds set status = 'failed', failure_message = $2 where id = $1", [rowId, message]);
      throw Errors.payment("返金できませんでした。決済代行サービスの管理画面を確認してください", "refund_failed");
    }
    await db.query("update public.refunds set failure_message = $2 where id = $1", [rowId, message]);
    throw Errors.payment("返金の結果を確認できませんでした。数分後に同じ金額でもう一度実行してください（二重に返金されることはありません）", "refund_unknown");
  }
  if (refund.status === "failed" || refund.status === "canceled") {
    await db.query("update public.refunds set status = $2, provider_refund_id = $3 where id = $1", [rowId, refund.status, refund.refundId]);
    throw Errors.payment("返金が決済代行サービスで拒否されました", "refund_failed");
  }

  await db.tx(async (q) => {
    const claimed = await q.query(
      "update public.refunds set provider_refund_id = $2, status = $3, failure_message = null where id = $1 and provider_refund_id is null returning id",
      [rowId, refund.refundId, refund.status],
    );
    if (claimed.length === 0) return; // already booked by a concurrent retry of the same request
    const updated = await one<{ refunded_amount: number }>(
      q,
      `update public.payments set refunded_amount = refunded_amount + $2,
              status = case when refunded_amount + $2 >= captured_amount then 'refunded' else 'partially_refunded' end
       where id = $1 returning refunded_amount`,
      [paymentId, amount],
    );
    await q.query(
      "insert into public.payment_events (payment_id, event_type, provider_event_id, amount) values ($1, 'refunded', $2, $3) on conflict do nothing",
      [paymentId, refund.refundId, amount],
    );
    const earning = await maybeOne<{ id: string; creator_id: string; status: string }>(
      q,
      "select id, creator_id, status from public.earnings where payment_id = $1 for update",
      [paymentId],
    );
    if (earning && creatorReversal > 0) {
      await move(q, {
        creatorId: earning.creator_id,
        mode: p.mode,
        entryType: "refund_reversal",
        from: reversalBucket(earning.status),
        to: "reversed",
        amount: creatorReversal,
        earningId: earning.id,
        refundId: rowId,
        idempotencyKey: `reversal:${rowId}`,
        memo: `返金に伴う報酬取消（${reason.slice(0, 40)}）`,
      });
      await q.query(
        `update public.earnings set reversed_amount = reversed_amount + $2,
                status = case when reversed_amount + $2 >= net_amount then 'reversed' else status end
         where id = $1`,
        [earning.id, creatorReversal],
      );
      await queueReversal(q, paymentId, creatorReversal);
    }
    await audit(q, {
      actorId,
      action: "payment.refund",
      targetType: "payment",
      targetId: paymentId,
      details: { amount, creatorReversal, reason, refundedTotal: updated.refunded_amount },
      ipHash,
    });
  });
  await executePendingReversals(paymentId);
  await notify({
    userId: p.customer_id,
    type: "payment_succeeded",
    title: "返金処理を行いました",
    body: `${amount.toLocaleString("ja-JP")}円を返金しました。カード会社によって反映まで日数がかかる場合があります。`,
    link: "/mypage/payments",
  });
  return { refundId: rowId };
}

/** Provider reported the final state of a refund (some refunds fail days later, e.g. closed cards). */
async function applyRefundStatus(providerRefundId: string, status: "pending" | "succeeded" | "failed" | "canceled"): Promise<void> {
  const db = await getDb();
  const failed = await db.tx(async (q) => {
    const r = await maybeOne<{ id: string; payment_id: string; amount: number; status: string }>(
      q,
      "select id, payment_id, amount, status from public.refunds where provider_refund_id = $1 for update",
      [providerRefundId],
    );
    if (!r || r.status === status || r.status === "failed" || r.status === "canceled") return null;
    await q.query("update public.refunds set status = $2 where id = $1", [r.id, status]);
    if (status !== "failed" && status !== "canceled") return null;
    // The money came back to the platform: the customer has NOT been refunded, so allow a new refund.
    // The creator reversal stays booked; the next refund reverses only what is still missing.
    await q.query(
      `update public.payments set refunded_amount = greatest(refunded_amount - $2, 0),
              status = case when refunded_amount - $2 <= 0 then 'captured' else 'partially_refunded' end
       where id = $1 and status in ('refunded', 'partially_refunded')`,
      [r.payment_id, r.amount],
    );
    await q.query(
      "insert into public.payment_events (payment_id, event_type, provider_event_id, amount) values ($1, 'refund_failed', $2, $3) on conflict do nothing",
      [r.payment_id, `${providerRefundId}:failed`, r.amount],
    );
    return r;
  });
  if (failed) {
    await notifyStaff({
      title: "返金がカード会社に拒否されました",
      body: `${failed.amount.toLocaleString("ja-JP")}円の返金が完了しませんでした。購入者に連絡のうえ、再度返金してください。`,
      link: "/admin/payments?tab=refunds",
      adminOnly: true,
    });
  }
}

// ---------------------------------------------------------------------------
// Stripe webhooks (signature already verified by the route)
// ---------------------------------------------------------------------------
export async function recordWebhookEvent(provider: "stripe" | "stripe_connect" | "livekit", eventId: string, eventType: string, payload: unknown): Promise<"new" | "duplicate"> {
  const db = await getDb();
  const rows = await db.query<{ id: string; status: string }>(
    `insert into public.webhook_events (provider, event_id, event_type, payload)
     values ($1, $2, $3, $4::jsonb)
     on conflict (provider, event_id) do update set attempts = public.webhook_events.attempts + 1
     returning id, status`,
    [provider, eventId, eventType, jsonParam(payload)],
  );
  return rows[0]?.status === "processed" || rows[0]?.status === "ignored" ? "duplicate" : "new";
}

export async function markWebhook(provider: string, eventId: string, status: "processed" | "failed" | "ignored", error?: string): Promise<void> {
  const db = await getDb();
  await db.query(
    `update public.webhook_events set status = $3, processed_at = case when $3 = 'failed' then null else now() end,
            last_error = $4, attempts = attempts + case when $3 = 'failed' then 1 else 0 end
     where provider = $1 and event_id = $2`,
    [provider, eventId, status, error?.slice(0, 500) ?? null],
  );
}

async function sessionForIntent(intentId: string): Promise<string | null> {
  const db = await getDb();
  const row = await maybeOne<{ call_session_id: string }>(db, "select call_session_id from public.payments where provider_intent_id = $1", [intentId]);
  return row?.call_session_id ?? null;
}

export async function handleStripeEvent(event: Stripe.Event): Promise<"processed" | "ignored"> {
  const db = await getDb();
  const provider = await getPaymentProvider();
  switch (event.type) {
    case "payment_intent.amount_capturable_updated": {
      const sessionId = await sessionForIntent(event.data.object.id);
      if (!sessionId) return "ignored";
      const { confirmAuthorization } = await import("./calls");
      await confirmAuthorization(sessionId, "webhook");
      return "processed";
    }
    case "payment_intent.succeeded": {
      const sessionId = await sessionForIntent(event.data.object.id);
      if (!sessionId) return "ignored";
      const intent = await provider.retrieveIntent(event.data.object.id);
      const s = await one<{ final_amount: number | null }>(db, "select final_amount from public.call_sessions where id = $1", [sessionId]);
      if (s.final_amount === null) return "ignored"; // capture happens only after the call ends
      await confirmCapture(sessionId, intent);
      return "processed";
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object;
      await db.query(
        `update public.payments set status = 'failed', failure_code = $2, failure_message = $3
         where provider_intent_id = $1 and status in ('requires_payment_method','requires_action','processing')`,
        [pi.id, pi.last_payment_error?.decline_code ?? pi.last_payment_error?.code ?? null, pi.last_payment_error?.message?.slice(0, 300) ?? null],
      );
      return "processed";
    }
    case "payment_intent.canceled": {
      await db.query(
        `update public.payments set status = 'canceled', canceled_at = now()
         where provider_intent_id = $1 and status not in ('captured','refunded','partially_refunded','disputed')`,
        [event.data.object.id],
      );
      return "processed";
    }
    case "refund.updated":
    case "refund.failed":
    case "refund.created": {
      const r = event.data.object;
      await applyRefundStatus(r.id, r.status === "succeeded" ? "succeeded" : r.status === "failed" ? "failed" : r.status === "canceled" ? "canceled" : "pending");
      return "processed";
    }
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed": {
      await handleDispute(event.data.object);
      return "processed";
    }
    case "account.updated": {
      const { syncConnectedAccount } = await import("./verification");
      await syncConnectedAccount(event.data.object.id);
      return "processed";
    }
    case "payout.paid":
    case "payout.failed":
    case "payout.canceled": {
      const { applyPayoutStatus } = await import("./earnings");
      const po = event.data.object;
      await applyPayoutStatus(po.id, event.type === "payout.paid" ? "paid" : "failed", po.failure_message ?? null);
      return "processed";
    }
    default:
      return "ignored";
  }
}

/** Dispute states in which the card network has actually taken the money back from the platform. */
const DISPUTE_OPEN = ["needs_response", "under_review"];

async function handleDispute(d: Stripe.Dispute): Promise<void> {
  const db = await getDb();
  const provider = await getPaymentProvider();
  const chargeId = typeof d.charge === "string" ? d.charge : d.charge.id;
  const intentId = typeof d.payment_intent === "string" ? d.payment_intent : (d.payment_intent?.id ?? null);
  const p = await maybeOne<PaymentRow>(
    db,
    "select * from public.payments where provider_charge_id = $1 or ($2::text is not null and provider_intent_id = $2)",
    [chargeId, intentId],
  );
  if (!p) return;
  const outcome = await db.tx(async (q): Promise<"opened" | "won" | "lost" | null> => {
    const before = await maybeOne<{ status: string }>(q, "select status from public.disputes where provider_dispute_id = $1 for update", [d.id]);
    const dispute = await one<{ id: string; creator_reversal_amount: number }>(
      q,
      `insert into public.disputes (payment_id, provider_dispute_id, amount, reason, status, evidence_due_by)
       values ($1, $2, $3, $4, $5, $6::timestamptz)
       on conflict (provider_dispute_id) do update set status = excluded.status, amount = excluded.amount,
         evidence_due_by = coalesce(excluded.evidence_due_by, public.disputes.evidence_due_by)
       returning id, creator_reversal_amount`,
      [
        p.id,
        d.id,
        d.amount,
        d.reason,
        d.status,
        d.evidence_details?.due_by ? new Date(d.evidence_details.due_by * 1000).toISOString() : null,
      ],
    );
    if (["won", "lost", "warning_closed"].includes(d.status)) {
      await q.query("update public.disputes set closed_at = coalesce(closed_at, now()) where id = $1", [dispute.id]);
    }
    const earning = await maybeOne<{ id: string; status: string; net_amount: number; reversed_amount: number; hold_until: Date | null; paid_at: Date | null }>(
      q,
      "select id, status, net_amount, reversed_amount, hold_until, paid_at from public.earnings where payment_id = $1 for update",
      [p.id],
    );
    const taken = DISPUTE_OPEN.includes(d.status) || d.status === "lost";
    if (taken) {
      await q.query("update public.payments set status = 'disputed' where id = $1 and status in ('captured', 'partially_refunded', 'refunded')", [p.id]);
    }
    if (taken && earning && dispute.creator_reversal_amount === 0) {
      const amount = earning.net_amount - earning.reversed_amount;
      if (amount > 0) {
        await move(q, {
          creatorId: p.creator_id,
          mode: p.mode,
          entryType: "dispute_reversal",
          from: reversalBucket(earning.status),
          to: "reversed",
          amount,
          earningId: earning.id,
          disputeId: dispute.id,
          idempotencyKey: `dispute:${dispute.id}:reverse`,
          memo: "チャージバックに伴う報酬保留",
        });
        await q.query("update public.earnings set reversed_amount = reversed_amount + $2, status = 'reversed' where id = $1", [earning.id, amount]);
        await q.query("update public.disputes set creator_reversal_amount = $2 where id = $1", [dispute.id, amount]);
        await queueReversal(q, p.id, amount);
      }
    }
    if (d.status === "won") {
      const back = dispute.creator_reversal_amount;
      const done = await maybeOne(q, "select 1 from public.ledger_entries where idempotency_key = $1", [`dispute:${dispute.id}:reinstate`]);
      if (!done && earning && back > 0) {
        // Give the share back: cancel the part of the reversal that never reached the provider, re-send the rest.
        const t = await maybeOne<{ id: string; pending_reversal: number }>(
          q,
          "select id, pending_reversal from public.transfers where payment_id = $1 and kind = 'charge' for update",
          [p.id],
        );
        const unexecuted = Math.min(t?.pending_reversal ?? 0, back);
        if (t && unexecuted > 0) await q.query("update public.transfers set pending_reversal = pending_reversal - $2 where id = $1", [t.id, unexecuted]);
        const resend = t ? back - unexecuted : 0;
        if (resend > 0) {
          const account = await one<{ provider_account_id: string }>(q, "select provider_account_id from public.connected_accounts where creator_id = $1", [p.creator_id]);
          // Throws when the platform balance is too low: everything rolls back and the webhook is retried.
          const sent = await provider.createTransfer({
            accountId: account.provider_account_id,
            amount: resend,
            idempotencyKey: `dispute:${dispute.id}:reinstate`,
            metadata: { disputeId: dispute.id, paymentId: p.id },
          });
          await q.query(
            `insert into public.transfers (earning_id, payment_id, creator_id, provider_transfer_id, amount, mode, kind, dispute_id)
             values ($1, $2, $3, $4, $5, $6, 'reinstatement', $7) on conflict (provider_transfer_id) do nothing`,
            [earning.id, p.id, p.creator_id, sent.transferId, resend, p.mode, dispute.id],
          );
        }
        const status = earning.paid_at ? "paid" : earning.hold_until && earning.hold_until.getTime() > Date.now() ? "held" : "available";
        await move(q, {
          creatorId: p.creator_id,
          mode: p.mode,
          entryType: "dispute_reinstated",
          from: "reversed",
          to: reversalBucket(status),
          amount: back,
          earningId: earning.id,
          disputeId: dispute.id,
          idempotencyKey: `dispute:${dispute.id}:reinstate`,
          memo: "チャージバック勝訴による報酬復元",
        });
        await q.query("update public.earnings set reversed_amount = greatest(reversed_amount - $2, 0), status = $3 where id = $1", [earning.id, back, status]);
      }
      await q.query(
        `update public.payments set status = case when refunded_amount >= captured_amount then 'refunded' when refunded_amount > 0 then 'partially_refunded' else 'captured' end
         where id = $1 and status = 'disputed'`,
        [p.id],
      );
    }
    if (before?.status === d.status) return null; // repeated delivery: nothing new to announce
    if (d.status === "won") return "won";
    if (d.status === "lost") return "lost";
    return before ? null : "opened";
  });
  await executePendingReversals(p.id);
  if (!outcome) return;
  const creator = await maybeOne<{ user_id: string }>(db, "select user_id from public.creator_profiles where id = $1", [p.creator_id]);
  const yen = `${d.amount.toLocaleString("ja-JP")}円`;
  await notifyStaff({
    title: outcome === "opened" ? "チャージバックが申請されました" : outcome === "won" ? "チャージバックに勝訴しました" : "チャージバックが確定しました（敗訴）",
    body:
      outcome === "opened"
        ? `${yen}の異議申し立てです。期限までに Stripe の管理画面で証拠を提出してください。`
        : outcome === "won"
          ? `${yen}が返還されました。出品者の報酬も自動で復元しました。`
          : `${yen}の返還が確定しました。`,
    link: "/admin/payments?tab=disputes",
    adminOnly: true,
  });
  if (creator && outcome !== "lost") {
    await notify({
      userId: creator.user_id,
      type: "payout",
      title: outcome === "opened" ? "報酬の一部が保留になりました" : "保留になっていた報酬が復元されました",
      body: outcome === "opened" ? "購入者のカード会社から支払いの異議申し立てがあったため、該当する通話の報酬を保留しています。" : undefined,
      link: "/creator/earnings",
    });
  }
}

// ---------------------------------------------------------------------------
// Reconciliation job
// ---------------------------------------------------------------------------
export async function reconcilePayments(): Promise<{ retriedCaptures: number; released: number; webhooksRetried: number }> {
  const db = await getDb();
  const provider = await getPaymentProvider();
  let retriedCaptures = 0;
  let released = 0;
  const toCapture = await db.query<{ call_session_id: string }>(
    `select p.call_session_id from public.payments p join public.call_sessions s on s.id = p.call_session_id
     where p.mode = $1 and s.final_amount > 0 and s.status in ('ending','completed')
       and p.status in ('authorized','capture_failed') and p.updated_at < now() - interval '1 minute'
     limit 50`,
    [provider.mode],
  );
  for (const r of toCapture) {
    await settleSessionPayment(r.call_session_id);
    retriedCaptures++;
  }
  const toRelease = await db.query<{ call_session_id: string }>(
    `select p.call_session_id from public.payments p join public.call_sessions s on s.id = p.call_session_id
     where p.mode = $1 and p.status in ('authorized','requires_payment_method','requires_action','failed')
       and (s.status in ('cancelled','missed','rejected','failed') or (s.status = 'completed' and coalesce(s.final_amount, 0) = 0))
       and p.updated_at < now() - interval '1 minute'
     limit 100`,
    [provider.mode],
  );
  for (const r of toRelease) {
    await cancelIntentQuietly(r.call_session_id);
    released++;
  }
  // Retry failed Stripe webhooks from the stored payload (signature was verified on first receipt).
  let webhooksRetried = 0;
  if (provider.kind === "stripe") {
    const failed = await db.query<{ provider: string; event_id: string; payload: Stripe.Event }>(
      "select provider, event_id, payload from public.webhook_events where provider in ('stripe','stripe_connect') and status = 'failed' and attempts < 6 limit 20",
    );
    for (const w of failed) {
      try {
        const result = await handleStripeEvent(w.payload);
        await markWebhook(w.provider, w.event_id, result);
      } catch (e) {
        await markWebhook(w.provider, w.event_id, "failed", e instanceof Error ? e.message : "retry failed");
      }
      webhooksRetried++;
    }
  }
  return { retriedCaptures, released, webhooksRetried };
}

export async function listCustomerPayments(userId: string) {
  const db = await getDb();
  return db.query<{
    id: string;
    call_session_id: string;
    status: string;
    mode: string;
    authorized_amount: number;
    captured_amount: number;
    refunded_amount: number;
    receipt_number: string | null;
    created_at: Date;
    captured_at: Date | null;
    creator_name: string;
    billed_minutes: number | null;
    price_per_minute: number;
  }>(
    `select p.id, p.call_session_id, p.status, p.mode, p.authorized_amount, p.captured_amount, p.refunded_amount, p.receipt_number,
            p.created_at, p.captured_at, c.display_name as creator_name, s.billed_minutes, s.price_per_minute
     from public.payments p
     join public.call_sessions s on s.id = p.call_session_id
     join public.creator_profiles c on c.id = p.creator_id
     where p.customer_id = $1 order by p.created_at desc limit 100`,
    [userId],
  );
}

export async function getReceipt(userId: string, paymentId: string, isStaff: boolean) {
  const db = await getDb();
  const r = await maybeOne<{
    id: string;
    customer_id: string;
    status: string;
    mode: string;
    captured_amount: number;
    refunded_amount: number;
    receipt_number: string | null;
    captured_at: Date | null;
    creator_name: string;
    billed_minutes: number | null;
    billable_seconds: number | null;
    price_per_minute: number;
    started_at: Date | null;
    nickname: string;
  }>(
    db,
    `select p.id, p.customer_id, p.status, p.mode, p.captured_amount, p.refunded_amount, p.receipt_number, p.captured_at,
            c.display_name as creator_name, s.billed_minutes, s.billable_seconds, s.price_per_minute, s.started_at, pc.nickname
     from public.payments p
     join public.call_sessions s on s.id = p.call_session_id
     join public.creator_profiles c on c.id = p.creator_id
     join public.public_profile_cards pc on pc.id = p.customer_id
     where p.id = $1`,
    [paymentId],
  );
  if (!r || (r.customer_id !== userId && !isStaff)) return null;
  return r;
}
