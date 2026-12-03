import "server-only";
import { getDb, maybeOne, one, type SqlParam } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors, PG_UNIQUE_VIOLATION, pgErrorCode } from "@/server/errors";
import { getPaymentProvider } from "@/server/providers/payments";
import { audit } from "./audit";
import { presenceSql } from "./presence";
import { getSettings } from "./settings";
import { notify } from "./notifications";
import { terminateSession } from "./calls";
import { isLive, type CallStatus } from "@/domain/call-state";

export interface Range {
  from: Date;
  to: Date;
  granularity: "day" | "week" | "month";
}

async function currentMode(): Promise<string> {
  try {
    return (await getPaymentProvider()).mode;
  } catch {
    return getEnv().demoMode ? "demo" : "test";
  }
}

export async function getKpis(range: Range) {
  const db = await getDb();
  const mode = await currentMode();
  const settings = await getSettings();
  const demo = getEnv().demoMode;
  const p: SqlParam[] = [range.from.toISOString(), range.to.toISOString(), mode, demo];
  const k = await one<Record<string, number>>(
    db,
    `select
       (select count(*)::int from public.profiles where status <> 'deleted' and ($4::boolean or not is_demo)) as total_members,
       (select count(*)::int from public.profiles where created_at >= $1::timestamptz and created_at < $2::timestamptz and ($4::boolean or not is_demo)) as new_members,
       (select count(*)::int from public.creator_profiles where status = 'approved' and ($4::boolean or not is_demo)) as creators,
       (select count(*)::int from public.creator_profiles c left join public.creator_status cs on cs.creator_id = c.id
          where c.status = 'approved' and ${presenceSql()} = 'online' and ($4::boolean or not c.is_demo)) as online_creators,
       (select count(*)::int from public.call_sessions where status in ('active','reconnecting')) as active_calls,
       (select count(*)::int from public.call_sessions where created_at >= $1::timestamptz and created_at < $2::timestamptz and status = 'completed' and final_amount > 0) as calls,
       (select coalesce(sum(billable_seconds),0)::float8 from public.call_sessions where created_at >= $1::timestamptz and created_at < $2::timestamptz and status = 'completed') as call_seconds,
       (select coalesce(avg(billable_seconds),0)::float8 from public.call_sessions where created_at >= $1::timestamptz and created_at < $2::timestamptz and status = 'completed' and billable_seconds > 0) as avg_call_seconds,
       (select coalesce(sum(captured_amount),0)::float8 from public.payments where mode = $3 and captured_at >= $1::timestamptz and captured_at < $2::timestamptz) as gmv,
       (select coalesce(sum(e.platform_fee + e.payment_fee),0)::float8 from public.earnings e join public.payments pm on pm.id = e.payment_id
          where e.mode = $3 and pm.captured_at >= $1::timestamptz and pm.captured_at < $2::timestamptz) as platform_revenue,
       (select coalesce(sum(e.net_amount - e.reversed_amount),0)::float8 from public.earnings e join public.payments pm on pm.id = e.payment_id
          where e.mode = $3 and pm.captured_at >= $1::timestamptz and pm.captured_at < $2::timestamptz) as creator_earnings,
       (select coalesce(sum(amount),0)::float8 from public.ledger_entries where mode = $3 and bucket in ('pending','held','available','processing')) as unpaid_earnings,
       (select coalesce(sum(r.amount),0)::float8 from public.refunds r join public.payments pm on pm.id = r.payment_id
          where pm.mode = $3 and r.status = 'succeeded' and r.created_at >= $1::timestamptz and r.created_at < $2::timestamptz) as refunds,
       (select count(*)::int from public.payments where mode = $3 and created_at >= $1::timestamptz and created_at < $2::timestamptz) as payments_started,
       (select count(*)::int from public.payments where mode = $3 and created_at >= $1::timestamptz and created_at < $2::timestamptz and authorized_at is not null) as payments_authorized,
       (select count(*)::int from public.call_sessions s join public.payments pm on pm.call_session_id = s.id
          where s.created_at >= $1::timestamptz and s.created_at < $2::timestamptz and pm.authorized_at is not null) as calls_rung,
       (select count(*)::int from public.call_sessions where created_at >= $1::timestamptz and created_at < $2::timestamptz and started_at is not null) as calls_connected,
       (select count(*)::int from (select customer_id from public.call_sessions where status = 'completed' and final_amount > 0 group by customer_id) x) as buyers,
       (select count(*)::int from (select customer_id from public.call_sessions where status = 'completed' and final_amount > 0 group by customer_id having count(*) >= 2) x) as repeat_buyers`,
    p,
  );
  const paymentFeeEstimate = Math.floor((k.gmv! * settings.paymentFeeRateBps) / 10000);
  return {
    ...k,
    payment_fee_estimate: paymentFeeEstimate,
    repeat_rate: k.buyers ? k.repeat_buyers! / k.buyers : 0,
    payment_success_rate: k.payments_started ? k.payments_authorized! / k.payments_started : 0,
    connect_rate: k.calls_rung ? k.calls_connected! / k.calls_rung : 0,
    mode,
  };
}

export async function getSeries(range: Range) {
  const db = await getDb();
  const mode = await currentMode();
  return db.query<{ bucket: string; gmv: number; fee: number; calls: number }>(
    `select to_char(date_trunc($4, pm.captured_at at time zone 'Asia/Tokyo'), 'YYYY-MM-DD') as bucket,
            sum(pm.captured_amount)::float8 as gmv,
            sum(coalesce(e.platform_fee, 0) + coalesce(e.payment_fee, 0))::float8 as fee,
            count(*)::int as calls
     from public.payments pm left join public.earnings e on e.payment_id = pm.id
     where pm.mode = $3 and pm.captured_at >= $1::timestamptz and pm.captured_at < $2::timestamptz
     group by 1 order by 1`,
    [range.from.toISOString(), range.to.toISOString(), mode, range.granularity],
  );
}

export async function getCreatorRanking(range: Range, limit = 10) {
  const db = await getDb();
  const mode = await currentMode();
  return db.query<{ creator_id: string; display_name: string; slug: string; gmv: number; calls: number; net: number }>(
    `select c.id as creator_id, c.display_name, c.slug, sum(pm.captured_amount)::float8 as gmv, count(*)::int as calls,
            sum(e.net_amount - e.reversed_amount)::float8 as net
     from public.payments pm join public.creator_profiles c on c.id = pm.creator_id left join public.earnings e on e.payment_id = pm.id
     where pm.mode = $3 and pm.captured_at >= $1::timestamptz and pm.captured_at < $2::timestamptz
     group by c.id, c.display_name, c.slug order by gmv desc limit $4`,
    [range.from.toISOString(), range.to.toISOString(), mode, limit],
  );
}

export async function getSourceConversion(range: Range) {
  const db = await getDb();
  return db.query<{ source: string; views: number; requests: number; completed: number }>(
    `with v as (
       select coalesce(nullif(utm_source, ''), nullif(referrer_host, ''), '(direct)') as source, count(*)::int as views
       from public.analytics_events where event_type = 'profile_view' and created_at >= $1::timestamptz and created_at < $2::timestamptz group by 1
     ), r as (
       select coalesce(nullif(cr.utm_source, ''), nullif(cr.referrer_host, ''), '(direct)') as source, count(*)::int as requests,
              count(*) filter (where s.status = 'completed' and s.final_amount > 0)::int as completed
       from public.call_requests cr join public.call_sessions s on s.request_id = cr.id
       where cr.created_at >= $1::timestamptz and cr.created_at < $2::timestamptz group by 1
     )
     select coalesce(v.source, r.source) as source, coalesce(v.views, 0) as views, coalesce(r.requests, 0) as requests, coalesce(r.completed, 0) as completed
     from v full outer join r on r.source = v.source order by views desc, requests desc limit 20`,
    [range.from.toISOString(), range.to.toISOString()],
  );
}

export async function getCreatorFunnel(range: Range) {
  const db = await getDb();
  return db.query<{ creator_id: string; display_name: string; views: number; checkouts: number; completed: number }>(
    `select c.id as creator_id, c.display_name,
            (select count(*)::int from public.analytics_events a where a.creator_id = c.id and a.event_type = 'profile_view' and a.created_at >= $1::timestamptz and a.created_at < $2::timestamptz) as views,
            (select count(*)::int from public.analytics_events a where a.creator_id = c.id and a.event_type = 'checkout_start' and a.created_at >= $1::timestamptz and a.created_at < $2::timestamptz) as checkouts,
            (select count(*)::int from public.call_sessions s where s.creator_id = c.id and s.status = 'completed' and s.final_amount > 0 and s.created_at >= $1::timestamptz and s.created_at < $2::timestamptz) as completed
     from public.creator_profiles c where c.status = 'approved' order by views desc limit 30`,
    [range.from.toISOString(), range.to.toISOString()],
  );
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------
export async function listUsers(q: string | undefined, page: number) {
  const db = await getDb();
  const term = q?.trim().toLowerCase() ?? "";
  return db.query<{ id: string; email: string | null; nickname: string; status: string; roles: string[]; created_at: Date; is_demo: boolean; no_show_count: number; total: number }>(
    `select p.id, u.email, p.nickname, p.status, p.created_at, p.is_demo, p.no_show_count,
            (select coalesce(json_agg(r.role order by r.role), '[]'::json) from public.user_roles r where r.user_id = p.id) as roles,
            count(*) over ()::int as total
     from public.profiles p join auth.users u on u.id = p.id
     where ($1 = '' or position($1 in lower(coalesce(u.email, ''))) > 0 or position($1 in lower(p.nickname)) > 0 or p.id::text = $1)
     order by p.created_at desc limit 50 offset $2`,
    [term, (Math.max(page, 1) - 1) * 50],
  );
}

export async function getUserDetail(userId: string) {
  const db = await getDb();
  const user = await maybeOne<{ id: string; email: string | null; nickname: string; status: string; suspended_until: Date | null; created_at: Date; no_show_count: number; late_cancel_count: number; is_demo: boolean }>(
    db,
    `select p.id, u.email, p.nickname, p.status, p.suspended_until, p.created_at, p.no_show_count, p.late_cancel_count, p.is_demo
     from public.profiles p join auth.users u on u.id = p.id where p.id = $1`,
    [userId],
  );
  if (!user) return null;
  const [roles, actions, reports, creator, identity, totals] = await Promise.all([
    db.query<{ role: string }>("select role from public.user_roles where user_id = $1", [userId]),
    db.query<{ id: string; action: string; reason: string; created_at: Date; expires_at: Date | null }>(
      "select id, action, reason, created_at, expires_at from public.moderation_actions where user_id = $1 order by created_at desc limit 20",
      [userId],
    ),
    db.query<{ id: string; category: string; status: string; created_at: Date }>(
      "select id, category, status, created_at from public.reports where target_user_id = $1 order by created_at desc limit 20",
      [userId],
    ),
    maybeOne<{ id: string; slug: string; status: string }>(db, "select id, slug, status from public.creator_profiles where user_id = $1", [userId]),
    maybeOne<{ verified_at: Date | null; last_id: string | null; last_status: string | null }>(
      db,
      `select p.identity_verified_at as verified_at, i.id as last_id, i.status as last_status
       from public.profiles p
       left join lateral (select id, status from public.identity_verifications x where x.user_id = p.id order by x.created_at desc limit 1) i on true
       where p.id = $1`,
      [userId],
    ),
    one<{ calls: number; spent: number; blocked_by: number; reports_made: number }>(
      db,
      `select (select count(*)::int from public.call_sessions where customer_id = $1 and status = 'completed' and final_amount > 0) as calls,
              (select coalesce(sum(captured_amount - refunded_amount), 0)::float8 from public.payments where customer_id = $1) as spent,
              (select count(*)::int from public.blocks where blocked_id = $1) as blocked_by,
              (select count(*)::int from public.reports where reporter_id = $1) as reports_made`,
      [userId],
    ),
  ]);
  return { ...user, roles: roles.map((r) => r.role), actions, reports, creator, identity, totals };
}

export async function setRole(actorId: string, userId: string, role: "moderator" | "admin", grant: boolean, ipHash?: string): Promise<void> {
  if (actorId === userId && !grant) throw Errors.invalid("自分自身の権限は削除できません");
  const db = await getDb();
  await db.tx(async (q) => {
    if (grant) await q.query("insert into public.user_roles (user_id, role, granted_by) values ($1, $2, $3) on conflict do nothing", [userId, role, actorId]);
    else await q.query("delete from public.user_roles where user_id = $1 and role = $2", [userId, role]);
    await audit(q, { actorId, action: grant ? "role.grant" : "role.revoke", targetType: "user", targetId: userId, details: { role }, ipHash });
  });
}

export async function listCreatorsAdmin(status: string | undefined) {
  const db = await getDb();
  return db.query<{ id: string; slug: string; display_name: string; status: string; verification: string | null; price_per_minute: number; call_count: number; rating_avg: number; created_at: Date; user_id: string; email: string | null; is_demo: boolean }>(
    `select c.id, c.slug, c.display_name, c.status, v.status as verification, c.price_per_minute, c.call_count, c.rating_avg, c.created_at, c.user_id, u.email, c.is_demo
     from public.creator_profiles c join auth.users u on u.id = c.user_id left join public.verifications v on v.creator_id = c.id
     where ($1::text is null or c.status = $1) order by c.created_at desc limit 200`,
    [status ?? null],
  );
}

export async function listCallsAdmin(status: string | undefined, page: number) {
  const db = await getDb();
  return db.query<{ id: string; status: string; created_at: Date; billable_seconds: number | null; final_amount: number | null; end_reason: string | null; creator_name: string; customer_nickname: string; is_demo: boolean; total: number }>(
    `select s.id, s.status, s.created_at, s.billable_seconds, s.final_amount, s.end_reason, c.display_name as creator_name, pc.nickname as customer_nickname, s.is_demo,
            count(*) over ()::int as total
     from public.call_sessions s join public.creator_profiles c on c.id = s.creator_id join public.public_profile_cards pc on pc.id = s.customer_id
     where ($1::text is null or s.status = $1) order by s.created_at desc limit 50 offset $2`,
    [status ?? null, (Math.max(page, 1) - 1) * 50],
  );
}

/** Everything needed to judge a dispute about one call: timeline, connection intervals, money, reports. */
export async function getCallDetail(id: string) {
  const db = await getDb();
  const call = await maybeOne<{
    id: string; status: string; created_at: Date; accepted_at: Date | null; started_at: Date | null; ended_at: Date | null; end_reason: string | null;
    price_per_minute: number; max_minutes: number; authorized_amount: number; billable_seconds: number | null; billed_minutes: number | null;
    final_amount: number | null; platform_fee: number | null; creator_earning: number | null; fee_rate_bps: number; is_demo: boolean; reservation_id: string | null;
    customer_id: string; customer_nickname: string; creator_user_id: string; creator_name: string; creator_slug: string; ended_by: string | null; ended_by_name: string | null;
  }>(
    db,
    `select s.*, pc.nickname as customer_nickname, c.display_name as creator_name, c.slug as creator_slug, eb.nickname as ended_by_name
     from public.call_sessions s
     join public.creator_profiles c on c.id = s.creator_id
     join public.public_profile_cards pc on pc.id = s.customer_id
     left join public.public_profile_cards eb on eb.id = s.ended_by
     where s.id = $1`,
    [id],
  );
  if (!call) return null;
  const [payment, intervals, events, reports] = await Promise.all([
    maybeOne<{ id: string; status: string; mode: string; authorized_amount: number; captured_amount: number; refunded_amount: number; receipt_number: string | null; provider_intent_id: string | null; failure_message: string | null; authorized_at: Date | null; captured_at: Date | null }>(
      db,
      "select id, status, mode, authorized_amount, captured_amount, refunded_amount, receipt_number, provider_intent_id, failure_message, authorized_at, captured_at from public.payments where call_session_id = $1",
      [id],
    ),
    db.query<{ id: string; started_at: Date; ended_at: Date | null }>("select id, started_at, ended_at from public.call_connection_intervals where session_id = $1 order by started_at", [id]),
    db.query<{ id: string; event_type: string; participant_role: string | null; occurred_at: Date; source: string; payload: Record<string, unknown> }>(
      "select id, event_type, participant_role, occurred_at, source, payload from public.call_events where session_id = $1 order by occurred_at, created_at limit 500",
      [id],
    ),
    db.query<{ id: string; category: string; status: string; created_at: Date }>("select id, category, status, created_at from public.reports where call_session_id = $1 order by created_at desc", [id]),
  ]);
  return { ...call, live: isLive(call.status as CallStatus), payment, intervals, events, reports };
}

/** Operator ends a running call (connected time up to now is billed) or drops one that has not started. */
export async function terminateCallByAdmin(actorId: string, id: string, reason: string, ipHash?: string): Promise<void> {
  if (!reason.trim()) throw Errors.invalid("理由を入力してください");
  const db = await getDb();
  const s = await maybeOne<{ status: CallStatus; customer_id: string; creator_user_id: string }>(
    db,
    "select status, customer_id, creator_user_id from public.call_sessions where id = $1",
    [id],
  );
  if (!s) throw Errors.notFound("通話が見つかりません");
  if (!isLive(s.status)) throw Errors.conflict("この通話は既に終了しています");
  await terminateSession(id, { reason: "admin_terminated", actorId });
  await audit(db, { actorId, action: "call.terminate", targetType: "call", targetId: id, details: { reason, from: s.status }, ipHash });
  for (const userId of [s.customer_id, s.creator_user_id]) {
    await notify({ userId, type: "moderation", title: "運営により通話を終了しました", body: `理由: ${reason.trim()}`, link: `/call/${id}/summary` });
  }
}

export async function listDisputesAdmin() {
  const db = await getDb();
  return db.query<{ id: string; provider_dispute_id: string; amount: number; reason: string | null; status: string; creator_reversal_amount: number; evidence_due_by: Date | null; closed_at: Date | null; created_at: Date; call_session_id: string; receipt_number: string | null; mode: string; creator_name: string; customer_nickname: string }>(
    `select d.id, d.provider_dispute_id, d.amount, d.reason, d.status, d.creator_reversal_amount, d.evidence_due_by, d.closed_at, d.created_at,
            pm.call_session_id, pm.receipt_number, pm.mode, c.display_name as creator_name, pc.nickname as customer_nickname
     from public.disputes d join public.payments pm on pm.id = d.payment_id join public.creator_profiles c on c.id = pm.creator_id
     join public.public_profile_cards pc on pc.id = pm.customer_id
     order by (d.closed_at is null) desc, d.created_at desc limit 200`,
  );
}

export async function listProblemWebhooks() {
  const db = await getDb();
  return db.query<{ id: string; provider: string; event_id: string; event_type: string; attempts: number; last_error: string | null; received_at: Date }>(
    "select id, provider, event_id, event_type, attempts, last_error, received_at from public.webhook_events where status = 'failed' order by received_at desc limit 50",
  );
}

/** Work waiting for the operators (dashboard + navigation). */
export async function getPendingWork() {
  const db = await getDb();
  return one<{ reports: number; identity: number; creators: number; appeals: number; tickets: number; capture_failed: number; disputes: number; pending_reversals: number; stuck_payouts: number }>(
    db,
    `select (select count(*)::int from public.reports where status in ('open', 'in_review')) as reports,
            (select count(*)::int from public.identity_verifications where status = 'submitted') as identity,
            (select count(*)::int from public.creator_profiles where status = 'pending_review') as creators,
            (select count(*)::int from public.appeals where status = 'open') as appeals,
            (select count(*)::int from public.support_tickets where status = 'open') as tickets,
            (select count(*)::int from public.payments where status = 'capture_failed') as capture_failed,
            (select count(*)::int from public.disputes where closed_at is null) as disputes,
            (select count(*)::int from public.transfers where pending_reversal > 0) as pending_reversals,
            (select count(*)::int from public.payouts where status = 'processing' and provider_payout_id is null and created_at < now() - interval '20 hours') as stuck_payouts`,
  );
}

export async function listReservationsAdmin() {
  const db = await getDb();
  return db.query<{ id: string; status: string; start_at: Date; duration_minutes: number; price_per_minute: number; creator_name: string; customer_nickname: string }>(
    `select r.id, r.status, r.start_at, r.duration_minutes, r.price_per_minute, c.display_name as creator_name, pc.nickname as customer_nickname
     from public.reservations r join public.creator_profiles c on c.id = r.creator_id join public.public_profile_cards pc on pc.id = r.customer_id
     order by r.start_at desc limit 200`,
  );
}

export async function listPaymentsAdmin(status: string | undefined) {
  const db = await getDb();
  return db.query<{ id: string; status: string; mode: string; provider: string; authorized_amount: number; captured_amount: number; refunded_amount: number; created_at: Date; provider_intent_id: string | null; creator_name: string; customer_nickname: string; receipt_number: string | null; failure_message: string | null }>(
    `select pm.id, pm.status, pm.mode, pm.provider, pm.authorized_amount, pm.captured_amount, pm.refunded_amount, pm.created_at, pm.provider_intent_id,
            c.display_name as creator_name, pc.nickname as customer_nickname, pm.receipt_number, pm.failure_message
     from public.payments pm join public.creator_profiles c on c.id = pm.creator_id join public.public_profile_cards pc on pc.id = pm.customer_id
     where ($1::text is null or pm.status = $1) order by pm.created_at desc limit 200`,
    [status ?? null],
  );
}

export async function listEarningsAdmin(status: string | undefined) {
  const db = await getDb();
  return db.query<{ id: string; status: string; mode: string; gross_amount: number; platform_fee: number; net_amount: number; reversed_amount: number; hold_until: Date | null; created_at: Date; creator_name: string }>(
    `select e.id, e.status, e.mode, e.gross_amount, e.platform_fee, e.net_amount, e.reversed_amount, e.hold_until, e.created_at, c.display_name as creator_name
     from public.earnings e join public.creator_profiles c on c.id = e.creator_id
     where ($1::text is null or e.status = $1) order by e.created_at desc limit 200`,
    [status ?? null],
  );
}

export async function listPayoutsAdmin() {
  const db = await getDb();
  return db.query<{ id: string; status: string; mode: string; amount: number; arrival_date: string | null; failure_message: string | null; created_at: Date; creator_name: string; provider_payout_id: string | null; needs_review: boolean }>(
    `select po.id, po.status, po.mode, po.amount, po.arrival_date, po.failure_message, po.created_at, c.display_name as creator_name, po.provider_payout_id,
            (po.status = 'processing' and po.provider_payout_id is null and po.created_at < now() - interval '20 hours') as needs_review
     from public.payouts po join public.creator_profiles c on c.id = po.creator_id order by po.created_at desc limit 200`,
  );
}

export async function listRefundsAdmin() {
  const db = await getDb();
  return db.query<{ id: string; status: string; amount: number; creator_reversal_amount: number; reason: string; created_at: Date; payment_id: string; receipt_number: string | null; failure_message: string | null }>(
    `select r.id, r.status, r.amount, r.creator_reversal_amount, r.reason, r.created_at, r.payment_id, pm.receipt_number, r.failure_message
     from public.refunds r join public.payments pm on pm.id = r.payment_id order by r.created_at desc limit 200`,
  );
}

export async function listReportsAdmin(status: string | undefined) {
  const db = await getDb();
  return db.query<{ id: string; category: string; detail: string | null; status: string; created_at: Date; reporter: string; target: string; target_user_id: string; call_session_id: string | null; review_id: string | null; resolution: string | null; attachments: number; attachments_purged: boolean }>(
    `select r.id, r.category, r.detail, r.status, r.created_at, a.nickname as reporter, b.nickname as target, r.target_user_id, r.call_session_id, r.review_id, r.resolution,
            cardinality(r.attachment_paths)::int as attachments, r.attachments_purged_at is not null as attachments_purged
     from public.reports r join public.public_profile_cards a on a.id = r.reporter_id join public.public_profile_cards b on b.id = r.target_user_id
     where ($1::text is null or r.status = $1) order by r.created_at desc limit 200`,
    [status ?? null],
  );
}

export async function listAppeals() {
  const db = await getDb();
  return db.query<{ id: string; body: string; status: string; created_at: Date; nickname: string; user_id: string }>(
    `select a.id, a.body, a.status, a.created_at, pc.nickname, a.user_id from public.appeals a join public.public_profile_cards pc on pc.id = a.user_id
     order by (a.status = 'open') desc, a.created_at desc limit 100`,
  );
}

export async function listSupportTickets() {
  const db = await getDb();
  return db.query<{ id: string; email: string; name: string | null; category: string; subject: string; body: string; status: string; admin_note: string | null; created_at: Date }>(
    "select id, email, name, category, subject, body, status, admin_note, created_at from public.support_tickets order by (status <> 'closed') desc, created_at desc limit 200",
  );
}

export async function updateSupportTicket(actorId: string, id: string, status: string, note: string | null, ipHash?: string) {
  const db = await getDb();
  await db.tx(async (q) => {
    await q.query("update public.support_tickets set status = $2, admin_note = $3 where id = $1", [id, status, note]);
    await audit(q, { actorId, action: "support.update", targetType: "support_ticket", targetId: id, details: { status }, ipHash });
  });
}

export async function listAuditLogs(page: number) {
  const db = await getDb();
  return db.query<{ id: number; action: string; target_type: string | null; target_id: string | null; details: Record<string, unknown>; created_at: Date; actor: string | null }>(
    `select l.id, l.action, l.target_type, l.target_id, l.details, l.created_at, pc.nickname as actor
     from public.audit_logs l left join public.public_profile_cards pc on pc.id = l.actor_id
     order by l.id desc limit 100 offset $1`,
    [(Math.max(page, 1) - 1) * 100],
  );
}

export async function listVerificationQueue() {
  const db = await getDb();
  return db.query<{ creator_id: string; display_name: string; slug: string; creator_status: string; verification: string; identity_status: string; age_verified: boolean; profile_review_status: string; created_at: Date; images: number }>(
    `select c.id as creator_id, c.display_name, c.slug, c.status as creator_status, v.status as verification, v.identity_status, v.age_verified,
            v.profile_review_status, c.created_at, (select count(*)::int from public.creator_images i where i.creator_id = c.id) as images
     from public.creator_profiles c join public.verifications v on v.creator_id = c.id
     order by (c.status = 'pending_review') desc, c.updated_at desc limit 200`,
  );
}

// ---------------------------------------------------------------------------
// Categories / announcements
// ---------------------------------------------------------------------------
export async function upsertCategory(actorId: string, input: { id?: string | null; slug: string; name: string; description: string | null; icon: string | null; sortOrder: number; isActive: boolean }, ipHash?: string) {
  const db = await getDb();
  try {
    await db.tx(async (q) => {
      if (input.id) {
        await q.query(
          "update public.categories set slug = $2, name = $3, description = $4, icon = $5, sort_order = $6, is_active = $7 where id = $1",
          [input.id, input.slug, input.name, input.description, input.icon, input.sortOrder, input.isActive],
        );
      } else {
        await q.query(
          "insert into public.categories (slug, name, description, icon, sort_order, is_active) values ($1, $2, $3, $4, $5, $6)",
          [input.slug, input.name, input.description, input.icon, input.sortOrder, input.isActive],
        );
      }
      await audit(q, { actorId, action: input.id ? "category.update" : "category.create", targetType: "category", targetId: input.id ?? input.slug, details: input, ipHash });
    });
  } catch (e) {
    if (pgErrorCode(e) === PG_UNIQUE_VIOLATION) throw Errors.conflict("このスラッグは既に使われています");
    throw e;
  }
}

export async function listAllCategories() {
  const db = await getDb();
  return db.query<{ id: string; slug: string; name: string; description: string | null; icon: string | null; sort_order: number; is_active: boolean; creators: number }>(
    `select c.*, (select count(*)::int from public.creator_categories cc where cc.category_id = c.id) as creators
     from public.categories c order by c.sort_order, c.name`,
  );
}

type Announcement = { title: string; body: string; audience: "all" | "customers" | "creators" };

async function deliverAnnouncement(a: Announcement): Promise<number> {
  const db = await getDb();
  const recipients = await db.query<{ id: string }>(
    `select p.id from public.profiles p where p.status = 'active'
     and ($1 = 'all' or ($1 = 'creators' and exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = 'creator'))
          or ($1 = 'customers' and not exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = 'creator')))
     limit 5000`,
    [a.audience],
  );
  for (const r of recipients) {
    await notify({ userId: r.id, type: "announcement", title: a.title, body: a.body.slice(0, 200), link: "/mypage/notifications" });
  }
  return recipients.length;
}

/** Edits an announcement. Publishing a draft notifies its audience once; later edits do not notify again. */
export async function updateAnnouncement(actorId: string, id: string, input: Announcement & { publish: boolean }, ipHash?: string): Promise<void> {
  const db = await getDb();
  const published = await db.tx(async (q) => {
    const before = await maybeOne<{ published_at: Date | null }>(q, "select published_at from public.announcements where id = $1 for update", [id]);
    if (!before) throw Errors.notFound("お知らせが見つかりません");
    const nowPublished = input.publish && !before.published_at;
    await q.query(
      "update public.announcements set title = $2, body = $3, audience = $4, published_at = coalesce(published_at, case when $5::boolean then now() end) where id = $1",
      [id, input.title, input.body, input.audience, input.publish],
    );
    await audit(q, { actorId, action: nowPublished ? "announcement.publish" : "announcement.update", targetType: "announcement", targetId: id, details: { title: input.title }, ipHash });
    return nowPublished;
  });
  if (published) await deliverAnnouncement(input);
}

export async function deleteAnnouncement(actorId: string, id: string, ipHash?: string): Promise<void> {
  const db = await getDb();
  await db.tx(async (q) => {
    const rows = await q.query<{ title: string }>("delete from public.announcements where id = $1 returning title", [id]);
    if (!rows[0]) throw Errors.notFound("お知らせが見つかりません");
    await audit(q, { actorId, action: "announcement.delete", targetType: "announcement", targetId: id, details: { title: rows[0].title }, ipHash });
  });
}

export async function createAnnouncement(actorId: string, input: { title: string; body: string; audience: "all" | "customers" | "creators"; publish: boolean }, ipHash?: string) {
  const db = await getDb();
  const id = await db.tx(async (q) => {
    const row = await one<{ id: string }>(
      q,
      "insert into public.announcements (title, body, audience, published_at, created_by) values ($1, $2, $3, case when $4 then now() else null end, $5) returning id",
      [input.title, input.body, input.audience, input.publish, actorId],
    );
    await audit(q, { actorId, action: "announcement.create", targetType: "announcement", targetId: row.id, details: { title: input.title, audience: input.audience }, ipHash });
    return row.id;
  });
  if (input.publish) await deliverAnnouncement(input);
  return id;
}

export async function listAnnouncements() {
  const db = await getDb();
  return db.query<{ id: string; title: string; body: string; audience: string; published_at: Date | null; created_at: Date }>(
    "select id, title, body, audience, published_at, created_at from public.announcements order by created_at desc limit 100",
  );
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------
function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: Record<string, unknown>[], columns: { key: string; label: string }[]): string {
  const header = columns.map((c) => csvCell(c.label)).join(",");
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(",")).join("\r\n");
  return `﻿${header}\r\n${body}\r\n`;
}

export async function exportDataset(kind: "users" | "transactions" | "earnings" | "payouts"): Promise<{ filename: string; csv: string }> {
  const db = await getDb();
  const stamp = new Date().toISOString().slice(0, 10);
  switch (kind) {
    case "users": {
      const rows = await db.query(
        `select p.id, p.nickname, p.status, p.created_at, p.is_demo,
                (select string_agg(role, '|') from public.user_roles r where r.user_id = p.id) as roles
         from public.profiles p order by p.created_at`,
      );
      return {
        filename: `users-${stamp}.csv`,
        csv: toCsv(rows, [
          { key: "id", label: "ユーザーID" },
          { key: "nickname", label: "ニックネーム" },
          { key: "status", label: "状態" },
          { key: "roles", label: "権限" },
          { key: "is_demo", label: "デモ" },
          { key: "created_at", label: "登録日時(UTC)" },
        ]),
      };
    }
    case "transactions": {
      const rows = await db.query(
        `select pm.id, pm.receipt_number, pm.mode, pm.status, pm.authorized_amount, pm.captured_amount, pm.refunded_amount, pm.application_fee_amount,
                pm.provider_intent_id, pm.created_at, pm.captured_at, c.display_name as creator, s.billed_minutes, s.price_per_minute
         from public.payments pm join public.creator_profiles c on c.id = pm.creator_id join public.call_sessions s on s.id = pm.call_session_id
         order by pm.created_at`,
      );
      return {
        filename: `transactions-${stamp}.csv`,
        csv: toCsv(rows, [
          { key: "id", label: "決済ID" },
          { key: "receipt_number", label: "領収番号" },
          { key: "mode", label: "モード" },
          { key: "status", label: "状態" },
          { key: "creator", label: "出品者" },
          { key: "price_per_minute", label: "分単価" },
          { key: "billed_minutes", label: "課金分数" },
          { key: "authorized_amount", label: "承認額" },
          { key: "captured_amount", label: "確定額" },
          { key: "refunded_amount", label: "返金額" },
          { key: "application_fee_amount", label: "運営手数料" },
          { key: "provider_intent_id", label: "PaymentIntent" },
          { key: "created_at", label: "作成日時(UTC)" },
          { key: "captured_at", label: "確定日時(UTC)" },
        ]),
      };
    }
    case "earnings": {
      const rows = await db.query(
        `select e.id, c.display_name as creator, e.mode, e.status, e.gross_amount, e.platform_fee, e.payment_fee, e.net_amount, e.reversed_amount,
                e.hold_until, e.available_at, e.paid_at, e.created_at
         from public.earnings e join public.creator_profiles c on c.id = e.creator_id order by e.created_at`,
      );
      return {
        filename: `earnings-${stamp}.csv`,
        csv: toCsv(rows, [
          { key: "id", label: "報酬ID" },
          { key: "creator", label: "出品者" },
          { key: "mode", label: "モード" },
          { key: "status", label: "状態" },
          { key: "gross_amount", label: "売上" },
          { key: "platform_fee", label: "運営手数料" },
          { key: "payment_fee", label: "決済手数料負担" },
          { key: "net_amount", label: "出品者報酬" },
          { key: "reversed_amount", label: "取消額" },
          { key: "hold_until", label: "保留期限(UTC)" },
          { key: "paid_at", label: "支払日時(UTC)" },
          { key: "created_at", label: "作成日時(UTC)" },
        ]),
      };
    }
    case "payouts": {
      const rows = await db.query(
        `select po.id, c.display_name as creator, po.mode, po.status, po.amount, po.arrival_date, po.provider_payout_id, po.created_at
         from public.payouts po join public.creator_profiles c on c.id = po.creator_id order by po.created_at`,
      );
      return {
        filename: `payouts-${stamp}.csv`,
        csv: toCsv(rows, [
          { key: "id", label: "出金ID" },
          { key: "creator", label: "出品者" },
          { key: "mode", label: "モード" },
          { key: "status", label: "状態" },
          { key: "amount", label: "金額" },
          { key: "arrival_date", label: "着金予定日" },
          { key: "provider_payout_id", label: "Payout ID" },
          { key: "created_at", label: "作成日時(UTC)" },
        ]),
      };
    }
  }
}
