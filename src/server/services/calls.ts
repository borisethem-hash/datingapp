import "server-only";
import { getDb, maybeOne, one, jsonParam, type Queryable } from "@/server/db";
import { getEnv, paymentsSimulated } from "@/server/env";
import { Errors, PG_UNIQUE_VIOLATION, isAppError, pgErrorCode } from "@/server/errors";
import { assertTransition, CALL_STATUS_LABELS, MEDIA_STATUSES, type CallStatus } from "@/domain/call-state";
import { computeCallCharge, authorizationAmount, hardLimitSeconds } from "@/domain/pricing";
import { splitRevenue, type FeePolicy } from "@/domain/fees";
import { comparePresenceEvents, computeIntervals, connectedSeconds, isConnectedNow, presentRoles, type PartyRole, type PresenceEvent } from "@/domain/intervals";
import type { PlatformSettings } from "@/domain/settings";
import type { SessionUser } from "@/server/auth/session";
import { getSettings } from "./settings";
import { isBlockedEitherWay } from "./blocks";
import { notify } from "./notifications";
import { accrue } from "./ledger";
import { getPaymentProvider } from "@/server/providers/payments";
import { getVoiceProvider, identityFor, parseIdentity, roomNameFor } from "@/server/providers/voice";
import { recordAnalytics } from "./analytics";
import { presenceSql } from "./presence";
import { assertCustomerIdentity } from "./identity";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface SessionRow {
  id: string;
  request_id: string;
  customer_id: string;
  creator_id: string;
  creator_user_id: string;
  reservation_id: string | null;
  status: CallStatus;
  price_per_minute: number;
  max_minutes: number;
  authorized_amount: number;
  fee_rate_bps: number;
  fee_rounding: FeePolicy["rounding"];
  payment_fee_bearer: FeePolicy["paymentFeeBearer"];
  payment_fee_rate_bps: number;
  hold_days: number;
  room_name: string | null;
  payment_deadline_at: Date | null;
  ring_expires_at: Date | null;
  accepted_at: Date | null;
  connect_deadline_at: Date | null;
  started_at: Date | null;
  ended_at: Date | null;
  reconnect_deadline_at: Date | null;
  end_reason: string | null;
  billable_seconds: number | null;
  billed_minutes: number | null;
  final_amount: number | null;
  platform_fee: number | null;
  creator_earning: number | null;
  is_demo: boolean;
  created_at: Date;
  updated_at: Date;
}

export type EndReason =
  | "customer_ended"
  | "creator_ended"
  | "limit_reached"
  | "disconnected"
  | "admin_terminated"
  | "blocked"
  | "emergency"
  | "rejected"
  | "missed"
  | "cancelled"
  | "payment_failed"
  | "connect_timeout"
  | "creator_unavailable"
  | "system";

const LIVE_SQL = `('requested','ringing','accepted','connecting','active','reconnecting','ending')`;

async function lockSession(q: Queryable, id: string): Promise<SessionRow> {
  const row = await maybeOne<SessionRow>(q, "select * from public.call_sessions where id = $1 for update", [id]);
  if (!row) throw Errors.notFound("通話が見つかりません");
  return row;
}

async function setStatus(q: Queryable, s: SessionRow, to: CallStatus, extra: Record<string, string | number | boolean | null> = {}): Promise<SessionRow> {
  assertTransition(s.status, to);
  const cols = Object.keys(extra);
  const sets = [`status = $2`, ...cols.map((c, i) => `${c} = $${i + 3}`)].join(", ");
  const values = [s.id, to, ...cols.map((c) => extra[c] ?? null)];
  const updated = await one<SessionRow>(q, `update public.call_sessions set ${sets} where id = $1 returning *`, values);
  await q.query(
    `insert into public.call_events (session_id, event_type, occurred_at, source, payload)
     values ($1, 'status_changed', now(), 'server', $2::jsonb)`,
    [s.id, jsonParam({ from: s.status, to, ...extra })],
  );
  return updated;
}

function iso(d: Date): string {
  return d.toISOString();
}

function addSeconds(seconds: number): string {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

function feePolicyOf(s: SessionRow): FeePolicy {
  return {
    feeRateBps: s.fee_rate_bps,
    rounding: s.fee_rounding,
    paymentFeeBearer: s.payment_fee_bearer,
    paymentFeeRateBps: s.payment_fee_rate_bps,
  };
}

function roleOf(s: SessionRow, userId: string): PartyRole | null {
  if (s.customer_id === userId) return "customer";
  if (s.creator_user_id === userId) return "creator";
  return null;
}

// ---------------------------------------------------------------------------
// 1. Request a call (customer)
// ---------------------------------------------------------------------------
export interface RequestCallInput {
  creatorId: string;
  maxMinutes: number;
  reservationId?: string | null;
  savedCardId?: string | null;
  saveCard?: boolean;
  attribution?: { utmSource?: string | null; utmMedium?: string | null; utmCampaign?: string | null; referrerHost?: string | null };
}

export interface RequestCallResult {
  sessionId: string;
  status: CallStatus;
  amount: number;
  clientSecret: string | null;
  provider: "stripe" | "demo";
  /** Why the saved card was not accepted (the same intent can be paid with another card). */
  message?: string;
}

/** Unpaid requests reserve the creator for a few minutes; more than this per hour is treated as abuse. */
const MAX_UNPAID_REQUESTS_PER_HOUR = 8;

/** Upper bound for max minutes: platform max, and never into the creator's next confirmed booking. */
export async function maxMinutesAllowed(q: Queryable, creatorId: string, settings: PlatformSettings, reservationId: string | null): Promise<number> {
  const next = await maybeOne<{ start_at: Date }>(
    q,
    `select start_at from public.reservations
     where creator_id = $1 and status = 'confirmed' and start_at > now() and ($2::uuid is null or id <> $2::uuid)
     order by start_at limit 1`,
    [creatorId, reservationId],
  );
  if (!next) return settings.maxCallMinutes;
  const minutes = Math.floor((next.start_at.getTime() - Date.now()) / 60000) - 2;
  return Math.max(0, Math.min(settings.maxCallMinutes, minutes));
}

export async function requestCall(customer: SessionUser, input: RequestCallInput): Promise<RequestCallResult> {
  const settings = await getSettings();
  if (!settings.paymentsEnabled) throw Errors.payment("現在、決済の受付を停止しています", "payments_disabled");
  const payments = await getPaymentProvider();
  await getVoiceProvider(); // fail fast with a configuration error before authorising anything
  const db = await getDb();

  const creator = await maybeOne<{
    id: string;
    user_id: string;
    display_name: string;
    price_per_minute: number;
    status: string;
    verification_status: string | null;
    account_status: string;
    is_demo: boolean;
    presence: string;
    account_id: string | null;
    charges_enabled: boolean | null;
    account_mode: string | null;
  }>(
    db,
    `select c.id, c.user_id, c.display_name, c.price_per_minute, c.status, c.is_demo, v.status as verification_status,
            p.status as account_status, ${presenceSql("c", "cs", "$2")} as presence,
            ca.provider_account_id as account_id, ca.charges_enabled, ca.mode as account_mode
     from public.creator_profiles c
     join public.profiles p on p.id = c.user_id
     left join public.verifications v on v.creator_id = c.id
     left join public.creator_status cs on cs.creator_id = c.id
     left join public.connected_accounts ca on ca.creator_id = c.id
     where c.id = $1`,
    [input.creatorId, customer.id],
  );
  if (!creator || (creator.is_demo && !getEnv().demoMode)) throw Errors.notFound("出品者が見つかりません");
  if (creator.status !== "approved" || creator.verification_status !== "verified" || creator.account_status !== "active") {
    throw Errors.forbidden("この出品者は現在通話を受け付けていません");
  }
  if (creator.user_id === customer.id) throw Errors.invalid("自分自身には通話を申し込めません");
  if (await isBlockedEitherWay(db, customer.id, creator.user_id)) {
    throw Errors.forbidden("この出品者には通話を申し込めません");
  }
  await assertCustomerIdentity(customer.id);
  const unpaid = await one<{ n: number }>(
    db,
    `select count(*)::int as n from public.call_sessions
     where customer_id = $1 and end_reason = 'payment_failed' and created_at > now() - interval '1 hour'`,
    [customer.id],
  );
  if (unpaid.n >= MAX_UNPAID_REQUESTS_PER_HOUR) {
    throw Errors.conflict("支払いの完了しない申し込みが続いたため、一時的に申し込みを制限しています。しばらくしてからお試しください", "too_many_unpaid");
  }
  if (payments.kind === "stripe" && (!creator.account_id || !creator.charges_enabled || creator.account_mode !== payments.mode)) {
    throw Errors.forbidden("出品者の報酬受取設定が完了していないため、現在購入できません");
  }

  // Price + limits: reservation snapshot or current price.
  let price = creator.price_per_minute;
  let feeRateBps = settings.feeRateBps;
  let maxCap = settings.maxCallMinutes;
  if (input.reservationId) {
    const r = await maybeOne<{
      id: string;
      customer_id: string;
      creator_id: string;
      status: string;
      start_at: Date;
      end_at: Date;
      price_per_minute: number;
      fee_rate_bps: number;
      duration_minutes: number;
    }>(db, "select * from public.reservations where id = $1", [input.reservationId]);
    if (!r || r.customer_id !== customer.id || r.creator_id !== creator.id) throw Errors.notFound("予約が見つかりません");
    if (r.status !== "confirmed" && r.status !== "in_progress") throw Errors.conflict("この予約は通話を開始できる状態ではありません");
    const opensAt = r.start_at.getTime() - settings.reservationJoinWindowMinutes * 60000;
    if (Date.now() < opensAt) throw Errors.conflict(`予約時間の${settings.reservationJoinWindowMinutes}分前から通話を開始できます`);
    if (Date.now() > r.end_at.getTime()) throw Errors.conflict("予約時間を過ぎています");
    price = r.price_per_minute;
    feeRateBps = r.fee_rate_bps;
    maxCap = Math.min(r.duration_minutes, Math.max(1, Math.ceil((r.end_at.getTime() - Date.now()) / 60000)));
  } else if (creator.presence !== "online") {
    throw creator.presence === "busy"
      ? Errors.conflict("現在ほかの方と通話中です。しばらくしてからお試しください", "creator_busy")
      : Errors.conflict("現在この出品者は受付を停止しています", "creator_unavailable");
  }

  if (!Number.isInteger(input.maxMinutes) || input.maxMinutes < 1) throw Errors.invalid("最大通話時間を選択してください");
  const allowed = Math.min(maxCap, await maxMinutesAllowed(db, creator.id, settings, input.reservationId ?? null));
  if (allowed < 1) throw Errors.conflict("まもなく予約が入っているため、現在は通話できません");
  if (input.maxMinutes > allowed) throw Errors.invalid(`最大通話時間は${allowed}分までです`);
  const amount = authorizationAmount(price, input.maxMinutes);

  // Exclusive control: lock the creator status row, expire overdue sessions, then insert.
  // The partial unique indexes on call_sessions are the final guarantee against double calls.
  let sessionId: string;
  const released: string[] = [];
  try {
    sessionId = await db.tx(async (q) => {
      await q.query("insert into public.creator_status (creator_id) values ($1) on conflict do nothing", [creator.id]);
      await q.query("select creator_id from public.creator_status where creator_id = $1 for update", [creator.id]);
      released.push(...(await expireStaleInTx(q, { creatorId: creator.id, customerId: customer.id })));
      // A request this customer abandoned on the payment screen must not block the next one.
      const abandoned = await q.query<SessionRow>("select * from public.call_sessions where customer_id = $1 and status = 'requested' for update", [customer.id]);
      for (const a of abandoned) {
        await setStatus(q, a, "cancelled", { end_reason: "payment_failed", ended_at: iso(new Date()) });
        released.push(a.id);
      }
      const live = await maybeOne<{ id: string; customer_id: string }>(
        q,
        `select id, customer_id from public.call_sessions where (creator_id = $1 or customer_id = $2) and status in ${LIVE_SQL} limit 1`,
        [creator.id, customer.id],
      );
      if (live) {
        throw live.customer_id === customer.id
          ? Errors.conflict("進行中の通話があります。終了してから新しい通話を申し込んでください", "customer_busy")
          : Errors.conflict("現在ほかの方と通話中です。しばらくしてからお試しください", "creator_busy");
      }
      const request = await one<{ id: string }>(
        q,
        `insert into public.call_requests (customer_id, creator_id, reservation_id, kind, requested_max_minutes,
                                          utm_source, utm_medium, utm_campaign, referrer_host)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [
          customer.id,
          creator.id,
          input.reservationId ?? null,
          input.reservationId ? "reservation" : "instant",
          input.maxMinutes,
          input.attribution?.utmSource?.slice(0, 100) ?? null,
          input.attribution?.utmMedium?.slice(0, 100) ?? null,
          input.attribution?.utmCampaign?.slice(0, 100) ?? null,
          input.attribution?.referrerHost?.slice(0, 200) ?? null,
        ],
      );
      const session = await one<{ id: string }>(
        q,
        `insert into public.call_sessions (request_id, customer_id, creator_id, creator_user_id, reservation_id, status,
            price_per_minute, max_minutes, authorized_amount, fee_rate_bps, fee_rounding, payment_fee_bearer,
            payment_fee_rate_bps, hold_days, payment_deadline_at, is_demo)
         values ($1, $2, $3, $4, $5, 'requested', $6, $7, $8, $9, $10, $11, $12, $13, $14::timestamptz, $15) returning id`,
        [
          request.id,
          customer.id,
          creator.id,
          creator.user_id,
          input.reservationId ?? null,
          price,
          input.maxMinutes,
          amount,
          feeRateBps,
          settings.feeRounding,
          settings.paymentFeeBearer,
          settings.paymentFeeRateBps,
          settings.payoutHoldDays,
          addSeconds(settings.paymentWindowSeconds),
          getEnv().demoMode,
        ],
      );
      await q.query(
        `insert into public.payments (call_session_id, customer_id, creator_id, provider, mode, authorized_amount, status)
         values ($1, $2, $3, $4, $5, $6, 'requires_payment_method')`,
        [session.id, customer.id, creator.id, payments.kind, payments.mode, amount],
      );
      await q.query(
        `insert into public.call_events (session_id, event_type, occurred_at, source, payload)
         values ($1, 'requested', now(), 'server', $2::jsonb)`,
        [session.id, jsonParam({ maxMinutes: input.maxMinutes, price })],
      );
      return session.id;
    });
  } catch (e) {
    if (pgErrorCode(e) === PG_UNIQUE_VIOLATION) {
      throw Errors.conflict("現在ほかの方と通話中です。しばらくしてからお試しください", "creator_busy");
    }
    throw e;
  } finally {
    for (const id of released) await cancelIntentQuietly(id);
  }

  // Create the card authorisation (outside the DB transaction).
  try {
    const customerRow = await one<{ stripe_customer_id: string | null }>(db, "select stripe_customer_id from public.profiles where id = $1", [customer.id]);
    const customerRef = await payments.ensureCustomer({ userId: customer.id, email: customer.email, existing: customerRow.stripe_customer_id });
    if (customerRef && customerRef !== customerRow.stripe_customer_id && payments.kind === "stripe") {
      await db.query("update public.profiles set stripe_customer_id = $2 where id = $1", [customer.id, customerRef]);
    }
    const intent = await payments.createAuthorization({
      amount,
      customerRef,
      connectedAccountId: creator.account_id,
      sessionId,
      description: `${settings.serviceName} 通話料金（最大${input.maxMinutes}分・${creator.display_name}）`,
      idempotencyKey: `authorize:${sessionId}`,
      paymentMethodId: input.savedCardId ?? null,
      saveCard: input.saveCard ?? false,
      returnUrl: `${getEnv().appUrl}/checkout/${creator.id}?session=${sessionId}`,
    });
    await db.query("update public.payments set provider_intent_id = $2, status = $3 where call_session_id = $1", [
      sessionId,
      intent.intentId,
      intent.status === "requires_action" ? "requires_action" : "requires_payment_method",
    ]);
    await recordAnalytics({ eventType: "checkout_start", creatorId: creator.id, userId: customer.id, ...input.attribution });
    let status: CallStatus = "requested";
    if (intent.status === "requires_capture") {
      status = (await confirmAuthorization(sessionId, "server")).status;
    }
    const declined = status === "requested" && Boolean(input.savedCardId) && intent.lastErrorCode !== null;
    return {
      sessionId,
      status,
      amount,
      clientSecret: intent.clientSecret,
      provider: payments.kind,
      message: declined ? "保存済みのカードが承認されませんでした。別のカードをご利用ください" : undefined,
    };
  } catch (e) {
    await db.tx(async (q) => {
      const s = await lockSession(q, sessionId);
      if (s.status === "requested") await setStatus(q, s, "failed", { end_reason: "payment_failed", ended_at: iso(new Date()) });
      await q.query("update public.payments set status = 'failed', failure_message = $2 where call_session_id = $1 and status <> 'captured'", [
        sessionId,
        "支払い承認の作成に失敗しました",
      ]);
    });
    await cancelIntentQuietly(sessionId);
    if (isAppError(e)) throw e;
    console.error("[calls] authorisation failed", e instanceof Error ? e.message : "unknown");
    throw Errors.payment("決済の準備に失敗しました。時間をおいて再度お試しください");
  }
}

// ---------------------------------------------------------------------------
// 2. Authorisation confirmed (client callback, webhook, or status poll)
// ---------------------------------------------------------------------------
export async function confirmAuthorization(
  sessionId: string,
  source: "client" | "webhook" | "poll" | "server",
): Promise<{ status: CallStatus; paymentStatus: string; message?: string }> {
  const db = await getDb();
  const settings = await getSettings();
  const payment = await maybeOne<{ provider_intent_id: string | null; status: string; authorized_amount: number }>(
    db,
    "select provider_intent_id, status, authorized_amount from public.payments where call_session_id = $1",
    [sessionId],
  );
  if (!payment?.provider_intent_id) throw Errors.notFound("決済情報が見つかりません");
  const provider = await getPaymentProvider();
  const intent = await provider.retrieveIntent(payment.provider_intent_id);
  if (intent.metadata.sessionId && intent.metadata.sessionId !== sessionId) throw Errors.forbidden("決済情報が一致しません");

  if (intent.status !== "requires_capture") {
    const failed = intent.lastErrorCode !== null;
    await db.query(
      `update public.payments set status = $2, failure_code = $3, failure_message = $4
       where call_session_id = $1 and status not in ('authorized','captured','canceled','refunded','partially_refunded')`,
      [sessionId, intent.status === "requires_action" ? "requires_action" : failed ? "failed" : "requires_payment_method", intent.lastErrorCode, intent.lastErrorMessage],
    );
    const s = await one<{ status: CallStatus }>(db, "select status from public.call_sessions where id = $1", [sessionId]);
    return {
      status: s.status,
      paymentStatus: intent.status,
      message: failed ? "カードの承認に失敗しました。別のカードでお試しください" : undefined,
    };
  }
  if (intent.amountCapturable < payment.authorized_amount) throw Errors.payment("承認金額が一致しません");

  let toNotify: SessionRow | null = null;
  let release = false;
  const result = await db.tx(async (q) => {
    const s = await lockSession(q, sessionId);
    if (s.status !== "requested") {
      // Already processed (duplicate webhook / double click) or the session is gone.
      if (["cancelled", "failed", "missed", "rejected"].includes(s.status)) release = true;
      return s;
    }
    if (s.payment_deadline_at && s.payment_deadline_at.getTime() < Date.now() - 60_000) {
      release = true;
      return setStatus(q, s, "cancelled", { end_reason: "payment_failed", ended_at: iso(new Date()) });
    }
    await q.query(
      `update public.payments set status = 'authorized', authorized_at = now(), failure_code = null, failure_message = null
       where call_session_id = $1`,
      [sessionId],
    );
    await q.query(
      `insert into public.payment_events (payment_id, event_type, provider_event_id, amount)
       select id, 'authorized', $2, $3 from public.payments where call_session_id = $1
       on conflict do nothing`,
      [sessionId, `authorized:${intent.intentId}`, intent.amountCapturable],
    );
    const updated = await setStatus(q, s, "ringing", { ring_expires_at: addSeconds(settings.ringTimeoutSeconds) });
    toNotify = updated;
    return updated;
  });
  if (release) await cancelIntentQuietly(sessionId);
  const n = toNotify as SessionRow | null;
  if (n) {
    await notify({
      userId: n.creator_user_id,
      type: "incoming_call",
      title: "通話の着信があります",
      body: `最大${n.max_minutes}分・${n.price_per_minute}円/分。${settings.ringTimeoutSeconds}秒以内に応答してください。`,
      link: "/creator/dashboard",
    });
    await recordAnalytics({ eventType: "payment_authorized", creatorId: n.creator_id, userId: n.customer_id });
  }
  void source;
  return { status: result.status, paymentStatus: "requires_capture" };
}

/** Simulated payments only (demo / PAYMENTS_MODE=mock): approve / decline from the checkout UI. */
export async function demoAuthorize(customer: SessionUser, sessionId: string, outcome: "approve" | "decline") {
  if (!paymentsSimulated()) throw Errors.forbidden();
  const db = await getDb();
  const p = await maybeOne<{ provider_intent_id: string; customer_id: string }>(
    db,
    "select provider_intent_id, customer_id from public.payments where call_session_id = $1",
    [sessionId],
  );
  if (!p || p.customer_id !== customer.id) throw Errors.notFound("決済情報が見つかりません");
  // PAYMENTS_MODE=mock authorises at creation and keeps no intent store: nothing to approve here.
  if (getEnv().demoMode) {
    const demo = await import("@/server/providers/payments/demo");
    if (outcome === "approve") await demo.demoApproveIntent(p.provider_intent_id);
    else await demo.demoDeclineIntent(p.provider_intent_id);
  }
  return confirmAuthorization(sessionId, "client");
}

// ---------------------------------------------------------------------------
// 3. Creator answers / rejects, customer cancels
// ---------------------------------------------------------------------------
export async function acceptCall(creator: SessionUser, sessionId: string): Promise<{ status: CallStatus }> {
  const settings = await getSettings();
  const voice = await getVoiceProvider();
  const db = await getDb();
  let missed = false;
  const s = await db.tx(async (q) => {
    const s = await lockSession(q, sessionId);
    if (s.creator_user_id !== creator.id) throw Errors.forbidden();
    if (s.status === "accepted" || s.status === "connecting" || s.status === "active") return s; // idempotent
    if (s.status !== "ringing") throw Errors.conflict("この着信は既に終了しています");
    if (s.ring_expires_at && s.ring_expires_at.getTime() < Date.now()) {
      missed = true;
      return setStatus(q, s, "missed", { end_reason: "missed", ended_at: iso(new Date()) });
    }
    if (await isBlockedEitherWay(q, s.customer_id, s.creator_user_id)) throw Errors.forbidden("ブロック中のユーザーです");
    return setStatus(q, s, "accepted", {
      accepted_at: iso(new Date()),
      connect_deadline_at: addSeconds(settings.connectTimeoutSeconds),
      room_name: roomNameFor(sessionId),
    });
  });
  if (missed) {
    await cancelIntentQuietly(sessionId);
    throw Errors.conflict("応答期限を過ぎたため着信は終了しました");
  }
  if (s.status !== "accepted") return { status: s.status };
  try {
    await voice.createRoom(roomNameFor(sessionId), {
      emptyTimeoutSeconds: settings.connectTimeoutSeconds,
      departureTimeoutSeconds: settings.reconnectGraceSeconds,
    });
  } catch {
    await terminateSession(sessionId, { reason: "system", actorId: null });
    throw Errors.conflict("通話ルームの作成に失敗しました。購入者への請求は発生しません");
  }
  const updated = await db.tx(async (q) => {
    const cur = await lockSession(q, sessionId);
    return cur.status === "accepted" ? setStatus(q, cur, "connecting") : cur;
  });
  return { status: updated.status };
}

export async function rejectCall(creator: SessionUser, sessionId: string): Promise<void> {
  const db = await getDb();
  const s = await db.tx(async (q) => {
    const s = await lockSession(q, sessionId);
    if (s.creator_user_id !== creator.id) throw Errors.forbidden();
    if (s.status !== "ringing") return null;
    return setStatus(q, s, "rejected", { end_reason: "rejected", ended_at: iso(new Date()), ended_by: creator.id });
  });
  if (!s) return;
  await cancelIntentQuietly(sessionId);
  await notify({
    userId: s.customer_id,
    type: "call_ended",
    title: "通話は成立しませんでした",
    body: "出品者が応答できませんでした。カードの支払承認は解放されます（請求は発生しません）。",
    link: `/call/${sessionId}/summary`,
  });
}

export async function cancelCall(customer: SessionUser, sessionId: string): Promise<void> {
  const db = await getDb();
  const s = await maybeOne<SessionRow>(db, "select * from public.call_sessions where id = $1", [sessionId]);
  if (!s || s.customer_id !== customer.id) throw Errors.notFound("通話が見つかりません");
  await terminateSession(sessionId, { reason: "cancelled", actorId: customer.id });
}

// ---------------------------------------------------------------------------
// 4. Media tokens (only the two participants, only while the call is live, short TTL)
// ---------------------------------------------------------------------------
export async function issueMediaToken(user: SessionUser, sessionId: string) {
  const voice = await getVoiceProvider();
  const db = await getDb();
  const s = await maybeOne<SessionRow>(db, "select * from public.call_sessions where id = $1", [sessionId]);
  if (!s) throw Errors.notFound("通話が見つかりません");
  const role = roleOf(s, user.id);
  if (!role) throw Errors.forbidden("この通話に参加する権限がありません");
  if (!MEDIA_STATUSES.includes(s.status) || !s.room_name) throw Errors.conflict("この通話には現在参加できません");
  if (await isBlockedEitherWay(db, s.customer_id, s.creator_user_id)) throw Errors.forbidden("ブロック中のため参加できません");
  const identity = identityFor(role, user.id);
  const token = await voice.issueToken({
    roomName: s.room_name,
    identity,
    displayName: role === "creator" ? "出品者" : "購入者",
    ttlSeconds: 600,
  });
  await db.query(
    `insert into public.call_events (session_id, event_type, participant_role, participant_identity, occurred_at, source)
     values ($1, 'token_issued', $2, $3, now(), 'server')`,
    [sessionId, role, identity],
  );
  return { token: token.token, url: token.url, identity, role, provider: voice.kind, expiresAt: token.expiresAt.toISOString() };
}

// ---------------------------------------------------------------------------
// 5. Voice events (LiveKit webhooks, LiveKit polling, demo client) -> intervals -> status
// ---------------------------------------------------------------------------
export interface VoiceEventInput {
  sessionId: string;
  type: PresenceEvent["type"] | "room_finished";
  identity: string | null;
  connectionId: string | null;
  occurredAt: Date;
  source: "livekit_webhook" | "poll" | "demo";
  externalId: string;
  payload?: Record<string, unknown>;
}

const EVENT_NAME: Record<VoiceEventInput["type"], string> = {
  joined: "participant_joined",
  left: "participant_left",
  audio_on: "track_published",
  audio_off: "track_unpublished",
  end: "call_ended",
  room_finished: "room_finished",
};

export async function recordVoiceEvent(ev: VoiceEventInput): Promise<{ duplicate: boolean; status: CallStatus | null }> {
  const settings = await getSettings();
  const db = await getDb();
  let finalizeReason: EndReason | null = null;
  const out = await db.tx(async (q) => {
    const s = await maybeOne<SessionRow>(q, "select * from public.call_sessions where id = $1 for update", [ev.sessionId]);
    if (!s) return { duplicate: false, status: null };
    const parsed = parseIdentity(ev.identity);
    let role: PartyRole | null = null;
    if (parsed) {
      const expected = parsed.role === "customer" ? s.customer_id : s.creator_user_id;
      if (expected !== parsed.userId) return { duplicate: false, status: s.status }; // unknown identity: ignore
      role = parsed.role;
    }
    const inserted = await q.query(
      `insert into public.call_events (session_id, event_type, participant_role, participant_identity, occurred_at, source, external_id, payload)
       values ($1, $2, $3, $4, $5::timestamptz, $6, $7, $8::jsonb)
       on conflict (session_id, external_id) where external_id is not null do nothing returning id`,
      [s.id, EVENT_NAME[ev.type], role, ev.connectionId, iso(ev.occurredAt), ev.source, ev.externalId, jsonParam(ev.payload ?? {})],
    );
    if (inserted.length === 0) return { duplicate: true, status: s.status };
    if (ev.type === "room_finished" && (s.status === "active" || s.status === "reconnecting")) {
      finalizeReason = "disconnected";
      return { duplicate: false, status: s.status };
    }
    const updated = await recomputeInTx(q, s, settings);
    return { duplicate: false, status: updated.status };
  });
  if (finalizeReason) await finalizeSession(ev.sessionId, { reason: finalizeReason, actorId: null });
  return out;
}

async function loadPresenceEvents(q: Queryable, sessionId: string): Promise<PresenceEvent[]> {
  const rows = await q.query<{ event_type: string; participant_role: PartyRole | null; participant_identity: string | null; occurred_at: Date; seq: number }>(
    `select event_type, participant_role, participant_identity, occurred_at, (extract(epoch from created_at) * 1000000)::float8 as seq from public.call_events
     where session_id = $1 and event_type in ('participant_joined','participant_left','track_published','track_unpublished','call_ended')`,
    [sessionId],
  );
  const map: Record<string, PresenceEvent["type"]> = {
    participant_joined: "joined",
    participant_left: "left",
    track_published: "audio_on",
    track_unpublished: "audio_off",
    call_ended: "end",
  };
  return rows.map((r) => ({
    type: map[r.event_type]!,
    role: r.participant_role,
    connectionId: r.participant_identity,
    at: r.occurred_at,
    seq: Number(r.seq),
  }));
}

/** Rebuilds billable intervals from the event log and applies the resulting status transition. */
async function recomputeInTx(q: Queryable, s: SessionRow, settings: PlatformSettings): Promise<SessionRow> {
  const events = await loadPresenceEvents(q, s.id);
  const intervals = computeIntervals(events);
  await q.query("delete from public.call_connection_intervals where session_id = $1", [s.id]);
  for (const i of intervals) {
    await q.query(
      "insert into public.call_connection_intervals (session_id, started_at, ended_at) values ($1, $2::timestamptz, $3::timestamptz)",
      [s.id, iso(i.start), i.end ? iso(i.end) : null],
    );
  }
  const connected = isConnectedNow(intervals);
  const present = presentRoles(events);
  let cur = s;
  if ((cur.status === "accepted" || cur.status === "connecting") && connected) {
    cur = await setStatus(q, cur, "active", { started_at: iso(intervals[0]!.start) });
  } else if (cur.status === "accepted" && (present.customer || present.creator)) {
    cur = await setStatus(q, cur, "connecting");
  } else if (cur.status === "active" && !connected) {
    cur = await setStatus(q, cur, "reconnecting", { reconnect_deadline_at: addSeconds(settings.reconnectGraceSeconds) });
  } else if (cur.status === "reconnecting" && connected) {
    cur = await setStatus(q, cur, "active", { reconnect_deadline_at: null });
  }
  return cur;
}

async function measured(q: Queryable, sessionId: string, until: Date): Promise<number> {
  const events = await loadPresenceEvents(q, sessionId);
  return connectedSeconds(computeIntervals(events), until);
}

// ---------------------------------------------------------------------------
// 6. Ending a call: finalisation + settlement
// ---------------------------------------------------------------------------
export async function endCall(user: SessionUser, sessionId: string, opts: { emergency?: boolean } = {}): Promise<void> {
  const db = await getDb();
  const s = await maybeOne<SessionRow>(db, "select * from public.call_sessions where id = $1", [sessionId]);
  if (!s) throw Errors.notFound("通話が見つかりません");
  const role = roleOf(s, user.id);
  if (!role) throw Errors.forbidden();
  const reason: EndReason = opts.emergency ? "emergency" : role === "customer" ? "customer_ended" : "creator_ended";
  await terminateSession(sessionId, { reason, actorId: user.id });
}

/**
 * Stops a session whatever its state. Before media starts nothing is charged and the authorisation
 * is released; once a connection existed the call is finalised and only connected time is billed.
 */
export async function terminateSession(sessionId: string, opts: { reason: EndReason; actorId: string | null }): Promise<void> {
  const db = await getDb();
  const outcome = await db.tx(async (q): Promise<{ action: "finalize" | "released" | "none"; row: SessionRow }> => {
    const s = await lockSession(q, sessionId);
    switch (s.status) {
      case "requested":
      case "ringing": {
        const to: CallStatus = opts.reason === "missed" && s.status === "ringing" ? "missed" : "cancelled";
        await setStatus(q, s, to, { end_reason: opts.reason, ended_at: iso(new Date()), ended_by: opts.actorId });
        return { action: "released", row: s };
      }
      case "accepted":
      case "connecting": {
        const to: CallStatus = opts.reason === "connect_timeout" || opts.reason === "system" ? "failed" : "cancelled";
        await setStatus(q, s, to, { end_reason: opts.reason, ended_at: iso(new Date()), ended_by: opts.actorId });
        return { action: "released", row: s };
      }
      case "active":
      case "reconnecting":
      case "ending":
        return { action: "finalize", row: s };
      default:
        return { action: "none", row: s };
    }
  });
  if (outcome.action === "finalize") {
    await finalizeSession(sessionId, opts);
    return;
  }
  if (outcome.action === "released") {
    await cancelIntentQuietly(sessionId);
    if (outcome.row.room_name) await closeRoomQuietly(outcome.row.room_name);
    const s = outcome.row;
    if (s && opts.reason !== "cancelled") {
      await notify({
        userId: s.customer_id,
        type: "call_ended",
        title: opts.reason === "missed" ? "出品者が応答しませんでした" : "通話は成立しませんでした",
        body: "カードの支払承認は解放されます（請求は発生しません）。",
        link: `/call/${sessionId}/summary`,
      });
    }
    if (s && opts.reason === "missed") {
      await notify({ userId: s.creator_user_id, type: "call_ended", title: "不在着信がありました", link: "/creator/calls" });
    }
  }
}

export async function finalizeSession(sessionId: string, opts: { reason: EndReason; actorId: string | null }): Promise<void> {
  const db = await getDb();
  const result = await db.tx(async (q) => {
    let s = await lockSession(q, sessionId);
    if (s.status !== "active" && s.status !== "reconnecting" && s.status !== "ending") return { s, fresh: false };
    const endedAt = new Date();
    await q.query(
      `insert into public.call_events (session_id, event_type, occurred_at, source, external_id, payload)
       values ($1, 'call_ended', $2::timestamptz, 'server', 'call_ended', $3::jsonb)
       on conflict (session_id, external_id) where external_id is not null do nothing`,
      [s.id, iso(endedAt), jsonParam({ reason: opts.reason })],
    );
    if (s.status !== "ending") s = await setStatus(q, s, "ending");
    const events = await loadPresenceEvents(q, s.id);
    const intervals = computeIntervals(events);
    await q.query("delete from public.call_connection_intervals where session_id = $1", [s.id]);
    for (const i of intervals) {
      await q.query(
        "insert into public.call_connection_intervals (session_id, started_at, ended_at) values ($1, $2::timestamptz, $3::timestamptz)",
        [s.id, iso(i.start), iso(i.end ?? endedAt)],
      );
    }
    const seconds = connectedSeconds(intervals, endedAt);
    const charge = computeCallCharge(seconds, s.price_per_minute, s.max_minutes);
    const split = splitRevenue(charge.amount, feePolicyOf(s));
    s = await one<SessionRow>(
      q,
      `update public.call_sessions set billable_seconds = $2, billed_minutes = $3, final_amount = $4, platform_fee = $5,
              creator_earning = $6, ended_at = $7::timestamptz, end_reason = $8, ended_by = $9
       where id = $1 returning *`,
      [s.id, charge.connectedSeconds, charge.billedMinutes, charge.amount, split.platformFee, split.creatorNet, iso(endedAt), opts.reason, opts.actorId],
    );
    if (charge.amount > 0) {
      const payment = await one<{ id: string; mode: "demo" | "test" | "live" }>(q, "select id, mode from public.payments where call_session_id = $1", [s.id]);
      const earning = await maybeOne<{ id: string }>(
        q,
        `insert into public.earnings (creator_id, call_session_id, payment_id, gross_amount, platform_fee, payment_fee, net_amount, status, mode)
         values ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)
         on conflict (call_session_id) do nothing returning id`,
        [s.creator_id, s.id, payment.id, charge.amount, split.platformFee, split.paymentFee, split.creatorNet, payment.mode],
      );
      if (earning && split.creatorNet > 0) {
        await accrue(q, {
          creatorId: s.creator_id,
          mode: payment.mode,
          entryType: "earning_accrued",
          bucket: "pending",
          amount: split.creatorNet,
          earningId: earning.id,
          idempotencyKey: `accrue:${s.id}`,
          memo: `通話 ${charge.billedMinutes}分`,
        });
      }
    }
    if (s.reservation_id) {
      await q.query("update public.reservations set status = 'completed' where id = $1 and status in ('confirmed','in_progress')", [s.reservation_id]);
    }
    return { s, fresh: true };
  });
  if (result.s.room_name) await closeRoomQuietly(result.s.room_name);
  if (!result.fresh) return;
  const { settleSessionPayment } = await import("./payments");
  await settleSessionPayment(sessionId);
}

export async function cancelIntentQuietly(sessionId: string): Promise<void> {
  const db = await getDb();
  const p = await maybeOne<{ provider_intent_id: string | null; status: string }>(
    db,
    "select provider_intent_id, status from public.payments where call_session_id = $1",
    [sessionId],
  );
  if (!p) return;
  if (["captured", "canceled", "refunded", "partially_refunded", "disputed"].includes(p.status)) return;
  if (!p.provider_intent_id) {
    await db.query("update public.payments set status = 'canceled', canceled_at = now() where call_session_id = $1", [sessionId]);
    return;
  }
  try {
    const provider = await getPaymentProvider();
    await provider.cancel(p.provider_intent_id, `cancel:${sessionId}`);
    await db.query(
      "update public.payments set status = 'canceled', canceled_at = now() where call_session_id = $1 and status not in ('captured','refunded','partially_refunded','disputed')",
      [sessionId],
    );
  } catch (e) {
    // Left for the reconcile job; an uncaptured authorisation also expires on its own.
    console.error("[calls] cancel authorisation failed", e instanceof Error ? e.message : "unknown");
  }
}

async function closeRoomQuietly(room: string): Promise<void> {
  try {
    const voice = await getVoiceProvider();
    await voice.closeRoom(room);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// 7. Timeouts / self-healing (called lazily from status polls and by cron)
// ---------------------------------------------------------------------------
/** Expires overdue pre-media sessions inside the caller's transaction; returns ids whose authorisation must be released. */
async function expireStaleInTx(q: Queryable, scope: { creatorId?: string; customerId?: string }): Promise<string[]> {
  const released: string[] = [];
  const rows = await q.query<SessionRow>(
    `select * from public.call_sessions
     where status in ('requested','ringing','accepted','connecting')
       and (($1::uuid is not null and creator_id = $1::uuid) or ($2::uuid is not null and customer_id = $2::uuid))
     for update`,
    [scope.creatorId ?? null, scope.customerId ?? null],
  );
  const now = Date.now();
  for (const s of rows) {
    if (s.status === "requested" && s.payment_deadline_at && s.payment_deadline_at.getTime() < now) {
      await setStatus(q, s, "cancelled", { end_reason: "payment_failed", ended_at: iso(new Date()) });
      released.push(s.id);
    } else if (s.status === "ringing" && s.ring_expires_at && s.ring_expires_at.getTime() < now) {
      await setStatus(q, s, "missed", { end_reason: "missed", ended_at: iso(new Date()) });
      released.push(s.id);
    } else if ((s.status === "accepted" || s.status === "connecting") && s.connect_deadline_at && s.connect_deadline_at.getTime() < now) {
      await setStatus(q, s, "failed", { end_reason: "connect_timeout", ended_at: iso(new Date()) });
      released.push(s.id);
    }
  }
  return released;
}

const lastProbe = new Map<string, number>();

/** Applies due timeouts / limits to one session. Safe to call repeatedly and concurrently. */
export async function sweepSession(sessionId: string): Promise<void> {
  if (getEnv().demoMode) {
    const { runDemoAutopilot } = await import("@/server/demo/autopilot");
    await runDemoAutopilot(sessionId);
  }
  const db = await getDb();
  const s = await maybeOne<SessionRow>(db, "select * from public.call_sessions where id = $1", [sessionId]);
  if (!s) return;
  const now = Date.now();

  // Late / lost webhook safety net: ask the payment provider directly.
  if (s.status === "requested") {
    const p = await maybeOne<{ provider_intent_id: string | null }>(db, "select provider_intent_id from public.payments where call_session_id = $1", [sessionId]);
    if (p?.provider_intent_id && (lastProbe.get(`pay:${sessionId}`) ?? 0) < now - 4000) {
      lastProbe.set(`pay:${sessionId}`, now);
      try {
        await confirmAuthorization(sessionId, "poll");
      } catch {
        // ignore transient provider errors
      }
    }
  }

  if (s.status === "requested" && s.payment_deadline_at && s.payment_deadline_at.getTime() < now) {
    return terminateSession(sessionId, { reason: "payment_failed", actorId: null });
  }
  if (s.status === "ringing" && s.ring_expires_at && s.ring_expires_at.getTime() < now) {
    return terminateSession(sessionId, { reason: "missed", actorId: null });
  }
  if ((s.status === "accepted" || s.status === "connecting") && s.connect_deadline_at && s.connect_deadline_at.getTime() < now) {
    return terminateSession(sessionId, { reason: "connect_timeout", actorId: null });
  }
  if (s.status === "reconnecting" && s.reconnect_deadline_at && s.reconnect_deadline_at.getTime() < now) {
    return finalizeSession(sessionId, { reason: "disconnected", actorId: null });
  }
  if (["connecting", "active", "reconnecting"].includes(s.status)) {
    await reconcilePresence(s);
  }
  if (s.status === "active" || s.status === "reconnecting") {
    const seconds = await measured(db, sessionId, new Date());
    if (seconds >= hardLimitSeconds(s.max_minutes)) {
      return finalizeSession(sessionId, { reason: "limit_reached", actorId: null });
    }
  }
}

/** Demo: detect closed tabs via missing heartbeats. LiveKit: compare with the room's participant list. */
async function reconcilePresence(s: SessionRow): Promise<void> {
  const key = `presence:${s.id}`;
  const now = Date.now();
  if ((lastProbe.get(key) ?? 0) > now - (getEnv().demoMode ? 3000 : 15000)) return;
  lastProbe.set(key, now);
  const db = await getDb();
  const events = await loadPresenceEvents(db, s.id);
  const present = new Map<string, PartyRole>();
  for (const e of [...events].sort(comparePresenceEvents)) {
    if (!e.role || !e.connectionId) continue;
    if (e.type === "joined" || e.type === "audio_on") present.set(e.connectionId, e.role);
    if (e.type === "left") present.delete(e.connectionId);
  }
  if (getEnv().demoMode) {
    const { lastDemoHeartbeat } = await import("./demo-voice");
    for (const [connectionId, role] of present) {
      if (connectionId.startsWith("demo-bot")) continue; // simulated participant (autopilot)
      const last = lastDemoHeartbeat(s.id, connectionId);
      if (last === undefined || last < now - 15000) {
        await recordVoiceEvent({
          sessionId: s.id,
          type: "left",
          identity: identityFor(role, role === "customer" ? s.customer_id : s.creator_user_id),
          connectionId,
          occurredAt: new Date(last ?? now - 15000),
          source: "demo",
          externalId: `demo:timeout:${connectionId}`,
        });
      }
    }
    return;
  }
  if (!s.room_name) return;
  const voice = await getVoiceProvider();
  let participants: Awaited<ReturnType<typeof voice.listParticipants>>;
  try {
    participants = await voice.listParticipants(s.room_name);
  } catch (e) {
    // An unanswered poll says nothing about who is in the room: never end a paid call because of it.
    console.warn("[calls] participant poll failed; skipping reconcile", s.id, e instanceof Error ? e.message : e);
    return;
  }
  const at = new Date();
  const live = new Set(participants.map((p) => p.connectionId));
  for (const [connectionId, role] of present) {
    if (!live.has(connectionId)) {
      await recordVoiceEvent({
        sessionId: s.id,
        type: "left",
        identity: identityFor(role, role === "customer" ? s.customer_id : s.creator_user_id),
        connectionId,
        occurredAt: at,
        source: "poll",
        externalId: `poll:left:${connectionId}:${at.getTime()}`,
      });
    }
  }
  // Last recorded event per connection, to repair lost participant / track webhooks.
  const lastType = new Map<string, string>();
  for (const e of [...events].sort(comparePresenceEvents)) {
    if (e.connectionId) lastType.set(e.connectionId, e.type);
  }
  for (const p of participants) {
    const last = lastType.get(p.connectionId);
    if (!p.hasAudio || last === "audio_on") continue;
    // Never seen before: back-date to LiveKit's join time. Seen (joined / left / audio_off): from now.
    // Whole seconds like the webhooks, so a "left" webhook of this same second still ends the connection.
    const occurredAt = last === undefined ? (p.joinedAt ?? at) : new Date(Math.floor(at.getTime() / 1000) * 1000);
    await recordVoiceEvent({
      sessionId: s.id,
      type: "audio_on",
      identity: p.identity,
      connectionId: p.connectionId,
      occurredAt,
      source: "poll",
      externalId: `poll:audio_on:${p.connectionId}:${occurredAt.getTime()}`,
    });
  }
}

/** Cron entry point: sweep every live session. */
export async function sweepAllSessions(): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ id: string }>(`select id from public.call_sessions where status in ${LIVE_SQL} order by updated_at limit 500`);
  for (const r of rows) {
    try {
      await sweepSession(r.id);
    } catch (e) {
      console.error("[calls] sweep failed", r.id, e instanceof Error ? e.message : "unknown");
    }
  }
  return rows.length;
}

// ---------------------------------------------------------------------------
// 8. Read models
// ---------------------------------------------------------------------------
export interface CallView {
  id: string;
  status: CallStatus;
  statusLabel: string;
  role: PartyRole;
  creator: { id: string; slug: string; displayName: string; imageUrl: string | null };
  peer: { nickname: string; avatarUrl: string | null };
  customerId: string;
  pricePerMinute: number;
  maxMinutes: number;
  authorizedAmount: number;
  connectedSeconds: number;
  currentAmount: number;
  remainingSeconds: number;
  limitWarning: boolean;
  ringExpiresAt: string | null;
  paymentDeadlineAt: string | null;
  reconnectDeadlineAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  billedMinutes: number | null;
  finalAmount: number | null;
  creatorEarning: number | null;
  payment: { status: string; mode: string; provider: string; receiptNumber: string | null };
  reservationId: string | null;
  hasReview: boolean;
  isDemo: boolean;
  serverTime: string;
}

export async function getCallView(user: SessionUser, sessionId: string, opts: { sweep?: boolean } = {}): Promise<CallView> {
  if (opts.sweep !== false) await sweepSession(sessionId);
  const settings = await getSettings();
  const db = await getDb();
  const s = await maybeOne<
    SessionRow & {
      slug: string;
      display_name: string;
      creator_image: string | null;
      customer_nickname: string;
      customer_avatar: string | null;
      payment_status: string;
      payment_mode: string;
      payment_provider: string;
      receipt_number: string | null;
      has_review: boolean;
    }
  >(
    db,
    `select s.*, c.slug, c.display_name,
            (select i.url from public.creator_images i where i.creator_id = c.id order by i.sort_order limit 1) as creator_image,
            pc.nickname as customer_nickname, pc.avatar_url as customer_avatar,
            p.status as payment_status, p.mode as payment_mode, p.provider as payment_provider, p.receipt_number,
            exists (select 1 from public.reviews r where r.call_session_id = s.id) as has_review
     from public.call_sessions s
     join public.creator_profiles c on c.id = s.creator_id
     join public.public_profile_cards pc on pc.id = s.customer_id
     left join public.payments p on p.call_session_id = s.id
     where s.id = $1`,
    [sessionId],
  );
  if (!s) throw Errors.notFound("通話が見つかりません");
  const role = roleOf(s, user.id);
  const staff = user.roles.includes("admin") || user.roles.includes("moderator");
  if (!role && !staff) throw Errors.notFound("通話が見つかりません");
  const now = new Date();
  const seconds = s.billable_seconds ?? (await measured(db, s.id, now));
  const live = computeCallCharge(seconds, s.price_per_minute, s.max_minutes);
  const remaining = Math.max(0, hardLimitSeconds(s.max_minutes) - seconds);
  return {
    id: s.id,
    status: s.status,
    statusLabel: CALL_STATUS_LABELS[s.status],
    role: role ?? "customer",
    creator: { id: s.creator_id, slug: s.slug, displayName: s.display_name, imageUrl: s.creator_image },
    peer:
      role === "creator"
        ? { nickname: s.customer_nickname, avatarUrl: s.customer_avatar }
        : { nickname: s.display_name, avatarUrl: s.creator_image },
    customerId: s.customer_id,
    pricePerMinute: s.price_per_minute,
    maxMinutes: s.max_minutes,
    authorizedAmount: s.authorized_amount,
    connectedSeconds: seconds,
    currentAmount: s.final_amount ?? live.amount,
    remainingSeconds: remaining,
    limitWarning: (s.status === "active" || s.status === "reconnecting") && remaining <= settings.limitWarningSeconds,
    ringExpiresAt: s.ring_expires_at ? iso(s.ring_expires_at) : null,
    paymentDeadlineAt: s.payment_deadline_at ? iso(s.payment_deadline_at) : null,
    reconnectDeadlineAt: s.reconnect_deadline_at ? iso(s.reconnect_deadline_at) : null,
    startedAt: s.started_at ? iso(s.started_at) : null,
    endedAt: s.ended_at ? iso(s.ended_at) : null,
    endReason: s.end_reason,
    billedMinutes: s.billed_minutes,
    finalAmount: s.final_amount,
    creatorEarning: role === "creator" || staff ? s.creator_earning : null,
    payment: { status: s.payment_status, mode: s.payment_mode, provider: s.payment_provider, receiptNumber: s.receipt_number },
    reservationId: s.reservation_id,
    hasReview: s.has_review,
    isDemo: s.is_demo,
    serverTime: iso(now),
  };
}

export async function getIncomingCalls(creatorId: string) {
  const db = await getDb();
  const rows = await db.query<{
    id: string;
    status: CallStatus;
    max_minutes: number;
    price_per_minute: number;
    ring_expires_at: Date | null;
    nickname: string;
    avatar_url: string | null;
    reservation_id: string | null;
    customer_id: string;
    previous_calls: number;
    verified: boolean;
  }>(
    `select s.id, s.status, s.max_minutes, s.price_per_minute, s.ring_expires_at, s.reservation_id, s.customer_id, pc.nickname, pc.avatar_url,
            (select count(*)::int from public.call_sessions x where x.customer_id = s.customer_id and x.creator_id = s.creator_id and x.status = 'completed' and x.final_amount > 0) as previous_calls,
            exists (select 1 from public.profiles p where p.id = s.customer_id and p.identity_verified_at is not null) as verified
     from public.call_sessions s join public.public_profile_cards pc on pc.id = s.customer_id
     where s.creator_id = $1 and s.status in ('ringing','accepted','connecting','active','reconnecting')
     order by s.created_at desc limit 3`,
    [creatorId],
  );
  const now = Date.now();
  for (const r of rows) {
    if (r.status === "ringing" && r.ring_expires_at && r.ring_expires_at.getTime() < now) await sweepSession(r.id);
  }
  return rows
    .filter((r) => !(r.status === "ringing" && r.ring_expires_at && r.ring_expires_at.getTime() < now))
    .map((r) => ({
      id: r.id,
      status: r.status,
      maxMinutes: r.max_minutes,
      pricePerMinute: r.price_per_minute,
      ringExpiresAt: r.ring_expires_at ? iso(r.ring_expires_at) : null,
      nickname: r.nickname,
      avatarUrl: r.avatar_url,
      isReservation: r.reservation_id !== null,
      customerId: r.customer_id,
      previousCalls: r.previous_calls,
      verified: r.verified,
    }));
}

export async function getActiveCallForUser(userId: string): Promise<{ id: string; status: CallStatus } | null> {
  const db = await getDb();
  return maybeOne<{ id: string; status: CallStatus }>(
    db,
    `select id, status from public.call_sessions
     where (customer_id = $1 or creator_user_id = $1) and status in ('accepted','connecting','active','reconnecting')
     order by created_at desc limit 1`,
    [userId],
  );
}

export interface CallHistoryRow {
  id: string;
  status: CallStatus;
  created_at: Date;
  started_at: Date | null;
  ended_at: Date | null;
  billable_seconds: number | null;
  billed_minutes: number | null;
  price_per_minute: number;
  final_amount: number | null;
  creator_earning: number | null;
  platform_fee: number | null;
  payment_status: string | null;
  creator_slug: string;
  creator_name: string;
  customer_nickname: string;
  customer_avatar: string | null;
  customer_id: string;
  has_review: boolean;
  is_demo: boolean;
  total: number;
}

export async function listCallHistory(userId: string, as: "customer" | "creator", page = 1, perPage = 20): Promise<CallHistoryRow[]> {
  const db = await getDb();
  const col = as === "customer" ? "s.customer_id" : "s.creator_user_id";
  return db.query<CallHistoryRow>(
    `select s.id, s.status, s.created_at, s.started_at, s.ended_at, s.billable_seconds, s.billed_minutes, s.price_per_minute,
            s.final_amount, s.creator_earning, s.platform_fee, p.status as payment_status, c.slug as creator_slug,
            c.display_name as creator_name, pc.nickname as customer_nickname, pc.avatar_url as customer_avatar, s.customer_id, s.is_demo,
            exists (select 1 from public.reviews r where r.call_session_id = s.id) as has_review,
            count(*) over ()::int as total
     from public.call_sessions s
     join public.creator_profiles c on c.id = s.creator_id
     join public.public_profile_cards pc on pc.id = s.customer_id
     left join public.payments p on p.call_session_id = s.id
     where ${col} = $1
     order by s.created_at desc limit $2 offset $3`,
    [userId, perPage, (page - 1) * perPage],
  );
}
