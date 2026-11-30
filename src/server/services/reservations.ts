import "server-only";
import { getDb, maybeOne, one, type Queryable } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors, PG_EXCLUSION_VIOLATION, pgErrorCode } from "@/server/errors";
import { availableSlots, isSlotAvailable, type DateOverride, type WeeklyWindow } from "@/domain/slots";
import { jstDateString } from "@/domain/time";
import type { SessionUser } from "@/server/auth/session";
import { isBlockedEitherWay } from "./blocks";
import { notify } from "./notifications";
import { getSettings } from "./settings";
import { recordAnalytics } from "./analytics";

export const RESERVATION_STATUS_LABELS: Record<string, string> = {
  pending: "承認待ち",
  confirmed: "予約確定",
  rejected: "お断り",
  cancelled_by_customer: "キャンセル（購入者）",
  cancelled_by_creator: "キャンセル（出品者）",
  cancelled_by_admin: "キャンセル（運営）",
  expired: "期限切れ",
  in_progress: "通話中",
  completed: "完了",
  no_show_customer: "無断キャンセル（購入者）",
  no_show_creator: "不在（出品者）",
};

async function loadScheduleInputs(q: Queryable, creatorId: string, from: Date, to: Date) {
  const rows = await q.query<{ kind: "weekly" | "date"; day_of_week: number | null; date: string | null; start_minute: number; end_minute: number; is_available: boolean }>(
    "select kind, day_of_week, date, start_minute, end_minute, is_available from public.creator_schedules where creator_id = $1",
    [creatorId],
  );
  const weekly: WeeklyWindow[] = rows
    .filter((r) => r.kind === "weekly" && r.is_available && r.day_of_week !== null)
    .map((r) => ({ dayOfWeek: r.day_of_week!, startMinute: r.start_minute, endMinute: r.end_minute }));
  const overrides: DateOverride[] = rows
    .filter((r) => r.kind === "date" && r.date)
    .map((r) => ({ date: r.date!, startMinute: r.start_minute, endMinute: r.end_minute, isAvailable: r.is_available }));
  const busyRows = await q.query<{ start_at: Date; end_at: Date }>(
    `select start_at, end_at from public.reservations
     where creator_id = $1 and status in ('pending','confirmed','in_progress') and end_at > $2::timestamptz and start_at < $3::timestamptz`,
    [creatorId, from.toISOString(), to.toISOString()],
  );
  return { weekly, overrides, busy: busyRows.map((b) => ({ start: b.start_at, end: b.end_at })) };
}

export async function getAvailability(creatorId: string, fromDate: string, days: number, durationMinutes: number) {
  const settings = await getSettings();
  const db = await getDb();
  const from = new Date(`${fromDate}T00:00:00+09:00`);
  const to = new Date(from.getTime() + (days + 1) * 86400000);
  const inputs = await loadScheduleInputs(db, creatorId, from, to);
  return availableSlots(
    {
      fromDate,
      days,
      durationMinutes,
      now: new Date(),
      minLeadMinutes: settings.reservationMinLeadMinutes,
      maxAdvanceDays: settings.reservationMaxAdvanceDays,
      stepMinutes: 30,
    },
    inputs.weekly,
    inputs.overrides,
    inputs.busy,
  );
}

export interface CreateReservationInput {
  creatorId: string;
  startAt: string;
  durationMinutes: number;
  message?: string | null;
}

export async function createReservation(customer: SessionUser, input: CreateReservationInput): Promise<{ id: string; status: string }> {
  const settings = await getSettings();
  if (!settings.paymentsEnabled) throw Errors.payment("現在、決済の受付を停止しているため予約できません", "payments_disabled");
  if (!settings.reservationDurations.includes(input.durationMinutes)) throw Errors.invalid("予約時間の長さが不正です");
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) throw Errors.invalid("日時が不正です");
  const db = await getDb();
  const profile = await one<{ no_show_count: number }>(db, "select no_show_count from public.profiles where id = $1", [customer.id]);
  if (profile.no_show_count >= settings.noShowLimit) {
    throw Errors.forbidden("無断キャンセルが続いたため、現在は予約機能をご利用いただけません。お問い合わせください");
  }
  const creator = await maybeOne<{ id: string; user_id: string; price_per_minute: number; accepts_reservations: boolean; status: string; v: string | null; account_status: string; is_demo: boolean; display_name: string }>(
    db,
    `select c.id, c.user_id, c.price_per_minute, c.accepts_reservations, c.status, c.is_demo, c.display_name, v.status as v, p.status as account_status
     from public.creator_profiles c join public.profiles p on p.id = c.user_id left join public.verifications v on v.creator_id = c.id
     where c.id = $1`,
    [input.creatorId],
  );
  if (!creator || (creator.is_demo && !getEnv().demoMode)) throw Errors.notFound("出品者が見つかりません");
  if (creator.status !== "approved" || creator.v !== "verified" || creator.account_status !== "active" || !creator.accepts_reservations) {
    throw Errors.forbidden("この出品者は現在予約を受け付けていません");
  }
  if (creator.user_id === customer.id) throw Errors.invalid("自分自身は予約できません");
  if (await isBlockedEitherWay(db, customer.id, creator.user_id)) throw Errors.forbidden("この出品者は予約できません");
  const now = Date.now();
  if (start.getTime() < now + settings.reservationMinLeadMinutes * 60000) throw Errors.invalid("この時間帯は予約受付を締め切りました");
  if (start.getTime() > now + settings.reservationMaxAdvanceDays * 86400000) throw Errors.invalid("予約可能な期間を超えています");

  const status = settings.reservationRequiresApproval ? "pending" : "confirmed";
  let id: string;
  try {
    id = await db.tx(async (q) => {
      await q.query("select id from public.creator_profiles where id = $1 for update", [creator.id]);
      const end = new Date(start.getTime() + input.durationMinutes * 60000);
      const inputs = await loadScheduleInputs(q, creator.id, new Date(start.getTime() - 86400000), new Date(end.getTime() + 86400000));
      if (!isSlotAvailable(start, input.durationMinutes, inputs.weekly, inputs.overrides, inputs.busy)) {
        throw Errors.conflict("選択した時間は予約できません。別の時間をお選びください", "slot_unavailable");
      }
      const row = await one<{ id: string }>(
        q,
        `insert into public.reservations (customer_id, creator_id, creator_user_id, start_at, end_at, duration_minutes,
                                          price_per_minute, fee_rate_bps, status, message, is_demo)
         values ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9, $10, $11) returning id`,
        [
          customer.id,
          creator.id,
          creator.user_id,
          start.toISOString(),
          end.toISOString(),
          input.durationMinutes,
          creator.price_per_minute,
          settings.feeRateBps,
          status,
          input.message?.slice(0, 500) || null,
          getEnv().demoMode,
        ],
      );
      return row.id;
    });
  } catch (e) {
    if (pgErrorCode(e) === PG_EXCLUSION_VIOLATION) throw Errors.conflict("この時間は他の予約が入りました。別の時間をお選びください", "slot_unavailable");
    throw e;
  }
  await notify({
    userId: creator.user_id,
    type: "reservation_requested",
    title: status === "pending" ? "新しい予約申請があります" : "新しい予約が入りました",
    body: `${formatJst(start)}〜（${input.durationMinutes}分）`,
    link: "/creator/reservations",
  });
  await recordAnalytics({ eventType: "booking_created", creatorId: creator.id, userId: customer.id });
  return { id, status };
}

function formatJst(d: Date): string {
  return new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

export async function respondToReservation(creator: SessionUser & { creatorId: string }, id: string, decision: "confirm" | "reject", reason?: string): Promise<void> {
  const db = await getDb();
  const r = await db.tx(async (q) => {
    const r = await maybeOne<{ id: string; status: string; customer_id: string; creator_id: string; start_at: Date }>(
      q,
      "select id, status, customer_id, creator_id, start_at from public.reservations where id = $1 for update",
      [id],
    );
    if (!r || r.creator_id !== creator.creatorId) throw Errors.notFound("予約が見つかりません");
    if (r.status !== "pending") throw Errors.conflict("この予約は既に処理されています");
    if (decision === "confirm" && r.start_at.getTime() < Date.now()) throw Errors.conflict("開始時刻を過ぎているため承認できません");
    await q.query("update public.reservations set status = $2, cancel_reason = $3 where id = $1", [
      id,
      decision === "confirm" ? "confirmed" : "rejected",
      decision === "reject" ? (reason ?? null) : null,
    ]);
    return r;
  });
  await notify({
    userId: r.customer_id,
    type: decision === "confirm" ? "reservation_confirmed" : "reservation_cancelled",
    title: decision === "confirm" ? "予約が確定しました" : "予約はお断りされました",
    body: `${formatJst(r.start_at)}〜${decision === "reject" && reason ? `\n理由: ${reason}` : ""}`,
    link: "/mypage/reservations",
  });
}

export async function cancelReservation(user: SessionUser, id: string, reason: string | null): Promise<{ late: boolean }> {
  const settings = await getSettings();
  const db = await getDb();
  const out = await db.tx(async (q) => {
    const r = await maybeOne<{ id: string; status: string; customer_id: string; creator_user_id: string; start_at: Date }>(
      q,
      "select id, status, customer_id, creator_user_id, start_at from public.reservations where id = $1 for update",
      [id],
    );
    if (!r || (r.customer_id !== user.id && r.creator_user_id !== user.id)) throw Errors.notFound("予約が見つかりません");
    if (!["pending", "confirmed"].includes(r.status)) throw Errors.conflict("この予約はキャンセルできません");
    const byCustomer = r.customer_id === user.id;
    const late = byCustomer && r.status === "confirmed" && r.start_at.getTime() - Date.now() < settings.reservationFreeCancelHours * 3600000;
    await q.query(
      `update public.reservations set status = $2, cancel_reason = $3, cancelled_by = $4, cancelled_at = now(), is_late_cancel = $5 where id = $1`,
      [id, byCustomer ? "cancelled_by_customer" : "cancelled_by_creator", reason?.slice(0, 300) ?? null, user.id, late],
    );
    if (late) await q.query("update public.profiles set late_cancel_count = late_cancel_count + 1 where id = $1", [user.id]);
    return { r, byCustomer, late };
  });
  await notify({
    userId: out.byCustomer ? out.r.creator_user_id : out.r.customer_id,
    type: "reservation_cancelled",
    title: "予約がキャンセルされました",
    body: `${formatJst(out.r.start_at)}〜${reason ? `\n理由: ${reason}` : ""}`,
    link: out.byCustomer ? "/creator/reservations" : "/mypage/reservations",
  });
  return { late: out.late };
}

export interface ReservationRow {
  id: string;
  status: string;
  start_at: Date;
  end_at: Date;
  duration_minutes: number;
  price_per_minute: number;
  message: string | null;
  cancel_reason: string | null;
  is_late_cancel: boolean;
  creator_id: string;
  creator_slug: string;
  creator_name: string;
  customer_nickname: string;
  is_demo: boolean;
}

export async function listReservations(userId: string, as: "customer" | "creator", scope: "upcoming" | "past" = "upcoming"): Promise<ReservationRow[]> {
  const db = await getDb();
  const col = as === "customer" ? "r.customer_id" : "r.creator_user_id";
  const cond = scope === "upcoming" ? "r.end_at >= now() and r.status in ('pending','confirmed','in_progress')" : "not (r.end_at >= now() and r.status in ('pending','confirmed','in_progress'))";
  return db.query<ReservationRow>(
    `select r.id, r.status, r.start_at, r.end_at, r.duration_minutes, r.price_per_minute, r.message, r.cancel_reason, r.is_late_cancel,
            r.creator_id, c.slug as creator_slug, c.display_name as creator_name, pc.nickname as customer_nickname, r.is_demo
     from public.reservations r
     join public.creator_profiles c on c.id = r.creator_id
     join public.public_profile_cards pc on pc.id = r.customer_id
     where ${col} = $1 and ${cond}
     order by r.start_at ${scope === "upcoming" ? "asc" : "desc"} limit 100`,
    [userId],
  );
}

/** Cron: reminders ~30 minutes before start. */
export async function sendReservationReminders(): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ id: string; customer_id: string; creator_user_id: string; start_at: Date; creator_id: string }>(
    `update public.reservations set reminder_sent_at = now()
     where status = 'confirmed' and reminder_sent_at is null and start_at between now() and now() + interval '30 minutes'
     returning id, customer_id, creator_user_id, start_at, creator_id`,
  );
  for (const r of rows) {
    const when = formatJst(r.start_at);
    await notify({ userId: r.customer_id, type: "reservation_reminder", title: "まもなく予約の時間です", body: `${when}〜。開始10分前から通話を開始できます。`, link: "/mypage/reservations" });
    await notify({ userId: r.creator_user_id, type: "reservation_reminder", title: "まもなく予約の時間です", body: `${when}〜。ダッシュボードを開いて着信をお待ちください。`, link: "/creator/dashboard" });
  }
  return rows.length;
}

/** Cron: expire unanswered requests and resolve no-shows after the slot ended. */
export async function resolveReservations(): Promise<{ expired: number; noShows: number }> {
  const settings = await getSettings();
  const db = await getDb();
  const expired = await db.query<{ id: string; customer_id: string }>(
    "update public.reservations set status = 'expired' where status = 'pending' and start_at < now() returning id, customer_id",
  );
  for (const r of expired) {
    await notify({ userId: r.customer_id, type: "reservation_cancelled", title: "予約申請が期限切れになりました", body: "出品者が開始時刻までに承認しませんでした。", link: "/mypage/reservations" });
  }
  const due = await db.query<{ id: string; customer_id: string; creator_user_id: string }>(
    `select id, customer_id, creator_user_id from public.reservations
     where status in ('confirmed','in_progress') and end_at < now() - make_interval(mins => $1)`,
    [settings.noShowGraceMinutes],
  );
  let noShows = 0;
  for (const r of due) {
    await db.tx(async (q) => {
      const attempt = await maybeOne<{ status: string }>(
        q,
        "select status from public.call_sessions where reservation_id = $1 order by created_at desc limit 1",
        [r.id],
      );
      let status: string;
      if (!attempt) {
        status = "no_show_customer";
        await q.query("update public.profiles set no_show_count = no_show_count + 1 where id = $1", [r.customer_id]);
        noShows++;
      } else if (["missed", "rejected"].includes(attempt.status)) {
        status = "no_show_creator";
        noShows++;
      } else {
        status = "completed";
      }
      await q.query("update public.reservations set status = $2 where id = $1 and status in ('confirmed','in_progress')", [r.id, status]);
    });
  }
  return { expired: expired.length, noShows };
}

export function reservationJoinState(r: { status: string; start_at: Date; end_at: Date }, joinWindowMinutes: number, now = new Date()) {
  if (r.status !== "confirmed" && r.status !== "in_progress") return "closed" as const;
  if (now.getTime() < r.start_at.getTime() - joinWindowMinutes * 60000) return "not_yet" as const;
  if (now.getTime() > r.end_at.getTime()) return "closed" as const;
  return "open" as const;
}

export { jstDateString };
