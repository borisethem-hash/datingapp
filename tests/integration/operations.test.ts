import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, maybeOne, one } from "@/server/db";
import { runJob, ranWithin, lastJobRuns } from "@/server/services/jobs";
import { acceptCall, demoAuthorize, endCall, getIncomingCalls, recordVoiceEvent, requestCall } from "@/server/services/calls";
import { createAnnouncement, deleteAnnouncement, getCallDetail, getPendingWork, listAnnouncements, listReportsAdmin, terminateCallByAdmin, updateAnnouncement } from "@/server/services/admin";
import { blockUser, unblockUser } from "@/server/services/blocks";
import { getCreatorBySlug, searchCreators } from "@/server/services/creators";
import { getMemberProfile } from "@/server/services/members";
import { expireStalePresence, getPresence, getPresenceMany, heartbeat, setPresence } from "@/server/services/presence";
import {
  addReportEvidence,
  createAppeal,
  createReport,
  getOwnModeration,
  moderateUser,
  purgeClosedReportEvidence,
  readReportEvidence,
  resolveAppeal,
  updateReport,
} from "@/server/services/reports";
import sharp from "sharp";
import { cancelReservationByAdmin, createReservation, resolveReservations } from "@/server/services/reservations";
import { listInvitations, createInvitation, revokeInvitation, applyAsCreator } from "@/server/services/verification";
import { updateNotificationPrefs, effectivePrefs, listNotifications, markRead } from "@/server/services/notifications";
import { getOwnProfile } from "@/server/services/users";
import { resetEnvCache } from "@/server/env";
import { jstToUtc, addDays, jstDateString } from "@/domain/time";
import { DEMO_ACCOUNTS } from "@/server/demo/seed";
import type { SessionUser } from "@/server/auth/session";
import { demoCreator, demoCustomer, otherCustomer, paymentRow, sessionRow, setHumanOnline, userByEmail } from "./helpers";

const ago = (s: number) => new Date(Date.now() - s * 1000);
let admin: SessionUser;
let creator: Awaited<ReturnType<typeof demoCreator>>;
let customer: SessionUser;

beforeAll(async () => {
  await getDb();
  admin = await userByEmail(DEMO_ACCOUNTS.admin);
  creator = await demoCreator();
  customer = await demoCustomer();
});

async function connectedCall(c: SessionUser, seconds: number): Promise<string> {
  await setHumanOnline(creator.creatorId);
  const r = await requestCall(c, { creatorId: creator.creatorId, maxMinutes: 30 });
  await demoAuthorize(c, r.sessionId, "approve");
  await acceptCall(creator, r.sessionId);
  await recordVoiceEvent({ sessionId: r.sessionId, type: "audio_on", identity: `customer:${c.id}`, connectionId: "c", occurredAt: ago(seconds), source: "demo", externalId: "c:on" });
  await recordVoiceEvent({ sessionId: r.sessionId, type: "audio_on", identity: `creator:${creator.id}`, connectionId: "k", occurredAt: ago(seconds), source: "demo", externalId: "k:on" });
  return r.sessionId;
}

async function notifications(userId: string, type: string) {
  return (await listNotifications(userId, 200)).filter((n) => n.type === type);
}

describe("定期ジョブ", () => {
  it("同時に実行されず、終わればロックが必ず解放される", async () => {
    const [a, b] = await Promise.all([runJob("reconcile"), runJob("reconcile")]);
    expect([a, b].filter((r) => r.skipped)).toHaveLength(1);
    expect(await runJob("reconcile")).not.toHaveProperty("skipped");
    const db = await getDb();
    expect(await db.query("select 1 from public.job_locks")).toHaveLength(0);
    expect(await ranWithin("reconcile", 5)).toBe(true);
    expect(await ranWithin("payouts", 5)).toBe(false);
    expect((await lastJobRuns()).find((r) => r.job_name === "reconcile")?.status).toBe("succeeded");
  });

  it("異常終了で残ったロックは期限切れ後に引き継がれる", async () => {
    const db = await getDb();
    await db.query("insert into public.job_locks (name, holder, locked_until) values ('payouts', 'crashed', now() + interval '1 hour')");
    expect(await runJob("payouts")).toEqual({ skipped: true });
    await db.query("update public.job_locks set locked_until = now() - interval '1 second' where name = 'payouts'");
    expect(await runJob("payouts")).toHaveProperty("released");
  });

  it("決済サービスが未設定でも、予約や受付状態の処理は止まらない", async () => {
    const env = await import("@/server/env");
    const spy = vi.spyOn(env, "getServiceStatus").mockReturnValue({ ...env.getServiceStatus(), payments: "missing" });
    const r = await runJob("reconcile");
    spy.mockRestore();
    expect(r).toMatchObject({ paymentsSkipped: "missing" });
    expect(r).toHaveProperty("reminders");
    expect(r).toHaveProperty("reservations");
    expect(r).not.toHaveProperty("errors");
  });
});

describe("オンライン・オフライン表示", () => {
  afterEach(() => resetEnvCache());

  it("受付中→離席中→受付停止、ハートビートが途切れるとオフラインになる", async () => {
    expect(await setPresence(creator.creatorId, "online")).toBe("online");
    expect(await setPresence(creator.creatorId, "away")).toBe("away");
    expect(await setPresence(creator.creatorId, "offline")).toBe("offline");
    await setPresence(creator.creatorId, "online");
    const db = await getDb();
    await db.query("update public.creator_status set last_heartbeat_at = now() - interval '80 seconds' where creator_id = $1", [creator.creatorId]);
    expect(await getPresence(creator.creatorId)).toBe("offline");
    expect(await heartbeat(creator.creatorId)).toBe("online");
    await db.query("update public.creator_status set last_heartbeat_at = now() - interval '80 seconds' where creator_id = $1", [creator.creatorId]);
    expect(await expireStalePresence()).toBe(1);
    expect(await heartbeat(creator.creatorId)).toBe("offline");
  });

  it("一覧用に複数人の状態をまとめて取得できる", async () => {
    await setHumanOnline(creator.creatorId);
    const other = await one<{ id: string }>(await getDb(), "select id from public.creator_profiles where slug = 'sakura'");
    const r = await getPresenceMany([creator.creatorId, other.id, "00000000-0000-4000-8000-000000000000"]);
    expect(r[creator.creatorId]).toBe("online");
    expect(Object.keys(r)).toHaveLength(2);
    expect(await getPresenceMany([])).toEqual({});
  });

  it("通話に必要なサービスが未設定なら受付を開始できない", async () => {
    const env = await import("@/server/env");
    const spy = vi.spyOn(env, "getServiceStatus").mockReturnValue({ ...env.getServiceStatus(), voice: "missing" });
    await expect(setPresence(creator.creatorId, "online")).rejects.toMatchObject({ code: "service_not_configured" });
    expect((await getCreatorBySlug("mii", null))?.callable).toBe(false);
    spy.mockRestore();
    expect((await getCreatorBySlug("mii", null))?.callable).toBe(true);
  });
});

describe("通話の申し込み", () => {
  it("支払い画面で放置した申し込みは、次の申し込み時に自動で取り消される", async () => {
    await setHumanOnline(creator.creatorId);
    const first = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 10 });
    const second = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 20 });
    expect((await sessionRow(first.sessionId)).status).toBe("cancelled");
    expect((await paymentRow(first.sessionId)).status).toBe("canceled");
    expect((await sessionRow(second.sessionId)).status).toBe("requested");
    // only the customer who is paying sees the creator as available
    expect(await getPresence(creator.creatorId, customer.id)).toBe("online");
    expect(await getPresence(creator.creatorId)).toBe("busy");
    expect(await getPresence(creator.creatorId, (await otherCustomer(1)).id)).toBe("busy");
    await expect(requestCall(await otherCustomer(1), { creatorId: creator.creatorId, maxMinutes: 10 })).rejects.toMatchObject({ code: "creator_busy" });
    await endCall(customer, second.sessionId);
  });

  it("支払わない申し込みを繰り返すと一時的に制限される", async () => {
    const u = await otherCustomer(8);
    await setHumanOnline(creator.creatorId);
    for (let i = 0; i < 9; i++) await requestCall(u, { creatorId: creator.creatorId, maxMinutes: 5 });
    await expect(requestCall(u, { creatorId: creator.creatorId, maxMinutes: 5 })).rejects.toMatchObject({ code: "too_many_unpaid" });
    const live = await one<{ id: string }>(await getDb(), "select id from public.call_sessions where customer_id = $1 and status = 'requested'", [u.id]);
    await endCall(u, live.id);
  });

  it("着信画面に相手との通話履歴が表示される", async () => {
    await setHumanOnline(creator.creatorId);
    const r = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 10 });
    await demoAuthorize(customer, r.sessionId, "approve");
    const [incoming] = await getIncomingCalls(creator.creatorId);
    expect(incoming).toMatchObject({ id: r.sessionId, customerId: customer.id, verified: false });
    expect(incoming!.previousCalls).toBeGreaterThan(0);
    await endCall(customer, r.sessionId);
  });
});

describe("管理画面：通話", () => {
  it("進行中の通話を強制終了でき、その時点までの料金が確定し、双方に理由が通知される", async () => {
    const id = await connectedCall(customer, 125);
    await expect(terminateCallByAdmin(admin.id, id, " ")).rejects.toMatchObject({ status: 422 });
    await terminateCallByAdmin(admin.id, id, "規約違反の通報");
    expect(await sessionRow(id)).toMatchObject({ status: "completed", end_reason: "admin_terminated", billed_minutes: 3, final_amount: 900 });
    for (const u of [customer.id, creator.id]) {
      expect((await notifications(u, "moderation")).some((n) => n.body?.includes("規約違反の通報"))).toBe(true);
    }
    await expect(terminateCallByAdmin(admin.id, id, "再度")).rejects.toMatchObject({ status: 409 });
    const d = await getCallDetail(id);
    expect(d).toMatchObject({ live: false, customer_id: customer.id });
    expect(d!.intervals).toHaveLength(1);
    expect(d!.events.length).toBeGreaterThan(4);
    expect(d!.payment).toMatchObject({ status: "captured", captured_amount: 900 });
    expect(await getCallDetail("00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});

describe("プロフィール表示", () => {
  it("会員プロフィールは、通話した出品者・本人・運営だけが見られる", async () => {
    const p = await getMemberProfile(creator, customer.id);
    expect(p).toMatchObject({ id: customer.id, isSelf: false, blockedByViewer: false });
    expect(p!.callCount).toBeGreaterThan(0);
    expect(Object.keys(p!)).not.toContain("email");
    expect((await getMemberProfile(customer, customer.id))?.isSelf).toBe(true);
    expect(await getMemberProfile(admin, customer.id)).not.toBeNull();
    expect(await getMemberProfile(await otherCustomer(1), customer.id)).toBeNull();
  });
});

describe("ブロック", () => {
  it("ブロックすると互いに一覧に表示されず、解除すると元に戻る", async () => {
    const listed = async (viewer: string) => (await searchCreators({ viewerId: viewer, perPage: 60 })).items.some((c) => c.id === creator.creatorId);
    expect(await listed(customer.id)).toBe(true);
    await blockUser(customer.id, creator.id);
    expect(await listed(customer.id)).toBe(false);
    expect(await getCreatorBySlug("mii", { id: customer.id, isStaff: false })).toMatchObject({ blockedByViewer: true, blockedViewer: false });
    await unblockUser(customer.id, creator.id);
    await blockUser(creator.id, customer.id);
    expect(await listed(customer.id)).toBe(false);
    expect(await getCreatorBySlug("mii", { id: customer.id, isStaff: false })).toMatchObject({ blockedByViewer: false, blockedViewer: true });
    expect((await getMemberProfile(creator, customer.id))?.blockedByViewer).toBe(true);
    await unblockUser(creator.id, customer.id);
    expect(await listed(customer.id)).toBe(true);
  });

  it("通話中にブロックすると通話が終了し、通話した分だけ課金される", async () => {
    const id = await connectedCall(customer, 61);
    await blockUser(creator.id, customer.id);
    expect(await sessionRow(id)).toMatchObject({ status: "completed", end_reason: "blocked", billed_minutes: 2 });
    await unblockUser(creator.id, customer.id);
  });
});

describe("通報・措置・異議申し立て", () => {
  it("通報にはスクリーンショットを3枚まで添付でき、運営だけが閲覧でき、対応完了の90日後に削除される", async () => {
    const shot = async (color: string) =>
      new Blob([new Uint8Array(await sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).png().toBuffer())], { type: "image/png" });
    const target = await otherCustomer(3);
    const reporter = await otherCustomer(4);
    const id = await createReport(reporter, { targetUserId: target.id, category: "harassment", detail: "暴言" });
    expect(await addReportEvidence(reporter, id, await shot("#ff0000"))).toBe(1);
    expect(await addReportEvidence(reporter, id, await shot("#00ff00"))).toBe(2);
    expect(await addReportEvidence(reporter, id, await shot("#0000ff"))).toBe(3);
    await expect(addReportEvidence(reporter, id, await shot("#ffffff"))).rejects.toThrow("3枚まで");
    // Only the reporter may attach, and not some text pretending to be an image.
    await expect(addReportEvidence(target, id, await shot("#ffffff"))).rejects.toThrow("見つかりません");
    await expect(addReportEvidence(reporter, id, new Blob(["not an image"], { type: "image/png" }))).rejects.toThrow();

    const row = (await listReportsAdmin(undefined)).find((r) => r.id === id)!;
    expect(row).toMatchObject({ attachments: 3, attachments_purged: false });
    const image = await readReportEvidence(admin.id, id, 1, undefined);
    expect(image.contentType).toBe("image/webp");
    expect((await sharp(Buffer.from(image.data)).metadata()).format).toBe("webp");
    const db = await getDb();
    const viewed = await one<{ n: number }>(db, "select count(*)::int as n from public.audit_logs where action = 'report.evidence_viewed' and target_id = $1", [id]);
    expect(viewed.n).toBe(1);

    // Closed reports keep their screenshots for 90 days.
    await updateReport(admin.id, id, { status: "resolved", resolution: "警告済み" });
    expect(await purgeClosedReportEvidence()).toBe(0);
    await expect(addReportEvidence(reporter, id, await shot("#ffffff"))).rejects.toThrow("追加できません");
    await db.query("update public.reports set resolved_at = now() - interval '91 days' where id = $1", [id]);
    expect(await purgeClosedReportEvidence()).toBeGreaterThanOrEqual(1);
    expect((await listReportsAdmin(undefined)).find((r) => r.id === id)).toMatchObject({ attachments: 0, attachments_purged: true });
    await expect(readReportEvidence(admin.id, id, 0, undefined)).rejects.toThrow("見つかりません");
  });

  it("通報は運営全員に通知され、対応が完了すると通報者に知らされる", async () => {
    const id = await createReport(customer, { creatorId: creator.creatorId, category: "minor", detail: "未成年の疑い" });
    for (const email of [DEMO_ACCOUNTS.admin, DEMO_ACCOUNTS.moderator]) {
      const u = await userByEmail(email);
      expect((await notifications(u.id, "staff_alert")).some((n) => n.title.startsWith("【至急】"))).toBe(true);
    }
    expect((await getPendingWork()).reports).toBeGreaterThan(0);
    await updateReport(admin.id, id, { status: "in_review" });
    expect(await notifications(customer.id, "report_result")).toHaveLength(0);
    await updateReport(admin.id, id, { status: "dismissed", resolution: "確認済み" });
    await updateReport(admin.id, id, { status: "dismissed", resolution: "追記" });
    expect(await notifications(customer.id, "report_result")).toHaveLength(1);
  });

  it("通報から措置を行うと通報は解決済みになり、通報者にも知らされる", async () => {
    const target = await otherCustomer(2);
    const id = await createReport(creator, { targetUserId: target.id, category: "harassment" });
    await moderateUser(admin.id, target.id, "warning", "暴言", { reportId: id });
    const r = await one<{ status: string; assigned_to: string }>(await getDb(), "select status, assigned_to from public.reports where id = $1", [id]);
    expect(r).toEqual({ status: "resolved", assigned_to: admin.id });
    expect(await notifications(creator.id, "report_result")).toHaveLength(1);
  });

  it("停止された会員は異議申し立てができ、認められると停止が解除される", async () => {
    const u = await otherCustomer(3);
    await expect(createAppeal(u, "措置を受けていないのに申し立て")).rejects.toMatchObject({ status: 409 });
    await moderateUser(admin.id, u.id, "suspend", "規約違反", { days: 7 });
    await createAppeal(u, "身に覚えがありません。確認をお願いします。");
    await expect(createAppeal(u, "二重の申し立て")).rejects.toMatchObject({ status: 409 });
    expect((await notifications(admin.id, "staff_alert")).some((n) => n.title === "異議申し立てがあります")).toBe(true);
    const a = await one<{ id: string }>(await getDb(), "select id from public.appeals where user_id = $1", [u.id]);
    await resolveAppeal(admin.id, a.id, "accepted", "確認の結果、停止を解除しました");
    const m = await getOwnModeration(u.id);
    expect(m.actions.map((x) => x.action)).toEqual(["restore", "suspend"]);
    expect(m.appeal).toMatchObject({ status: "accepted" });
    const p = await one<{ status: string }>(await getDb(), "select status from public.profiles where id = $1", [u.id]);
    expect(p.status).toBe("active");
  });
});

describe("予約", () => {
  async function monday(hour: number): Promise<string> {
    let date = addDays(jstDateString(new Date()), 2);
    while (new Date(`${date}T12:00:00+09:00`).getUTCDay() !== 1) date = addDays(date, 1);
    return jstToUtc(date, hour * 60).toISOString();
  }

  it("運営が予約をキャンセルでき、双方に理由が通知される", async () => {
    const r = await createReservation(customer, { creatorId: creator.creatorId, startAt: await monday(21), durationMinutes: 30 });
    await cancelReservationByAdmin(admin.id, r.id, "出品者の都合");
    const row = await one<{ status: string }>(await getDb(), "select status from public.reservations where id = $1", [r.id]);
    expect(row.status).toBe("cancelled_by_admin");
    for (const u of [customer.id, creator.id]) expect((await notifications(u, "reservation_cancelled")).some((n) => n.body?.includes("出品者の都合"))).toBe(true);
    await expect(cancelReservationByAdmin(admin.id, r.id, "再度")).rejects.toMatchObject({ status: 409 });
  });

  it("予約の終了後、通話の結果に応じて完了・不在・無断キャンセルを判定する", async () => {
    const db = await getDb();
    const make = async (n: number, minutesAgo: number) => {
      const u = await otherCustomer(n);
      const start = new Date(Date.now() - minutesAgo * 60000);
      const row = await one<{ id: string }>(
        db,
        `insert into public.reservations (customer_id, creator_id, creator_user_id, start_at, end_at, duration_minutes, price_per_minute, fee_rate_bps, status)
         values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 15, 300, 1500, 'confirmed') returning id`,
        [u.id, creator.creatorId, creator.id, start.toISOString(), new Date(start.getTime() + 15 * 60000).toISOString()],
      );
      return { id: row.id, user: u };
    };
    const session = async (r: { id: string; user: SessionUser }, status: string, extra = "") => {
      const req = await one<{ id: string }>(db, "insert into public.call_requests (customer_id, creator_id, kind, requested_max_minutes) values ($1, $2, 'reservation', 15) returning id", [r.user.id, creator.creatorId]);
      await db.query(
        `insert into public.call_sessions (request_id, customer_id, creator_id, creator_user_id, reservation_id, status, price_per_minute, max_minutes, authorized_amount, fee_rate_bps, fee_rounding, payment_fee_bearer, payment_fee_rate_bps, hold_days${extra ? ", accepted_at" : ""})
         values ($1, $2, $3, $4, $5, $6, 300, 15, 4500, 1500, 'floor', 'platform', 360, 14${extra ? ", now()" : ""})`,
        [req.id, r.user.id, creator.creatorId, creator.id, r.id, status],
      );
    };
    const never = await make(4, 60);
    const unpaid = await make(5, 80);
    await session(unpaid, "cancelled");
    const unanswered = await make(6, 100);
    await session(unanswered, "missed");
    await session(unanswered, "cancelled"); // a later unpaid retry does not turn it into the customer's fault
    const broken = await make(7, 120);
    await session(broken, "failed", "accepted");
    await resolveReservations();
    const status = async (id: string) => (await one<{ status: string }>(db, "select status from public.reservations where id = $1", [id])).status;
    expect(await status(never.id)).toBe("no_show_customer");
    expect(await status(unpaid.id)).toBe("no_show_customer");
    expect(await status(unanswered.id)).toBe("no_show_creator");
    expect(await status(broken.id)).toBe("expired");
    const count = async (u: SessionUser) => (await one<{ n: number }>(db, "select no_show_count as n from public.profiles where id = $1", [u.id])).n;
    expect([await count(never.user), await count(unpaid.user), await count(unanswered.user), await count(broken.user)]).toEqual([1, 1, 0, 0]);
    await resolveReservations();
    expect(await count(never.user)).toBe(1);
  });
});

describe("お知らせ・招待・通知設定", () => {
  it("下書きを後から公開でき、通知は一度だけ送られる", async () => {
    const id = await createAnnouncement(admin.id, { title: "メンテナンス", body: "本文", audience: "customers", publish: false });
    expect((await notifications(customer.id, "announcement")).some((n) => n.title === "メンテナンス")).toBe(false);
    const edit = { title: "メンテナンスのお知らせ", body: "本文2", audience: "customers" as const, publish: true };
    await updateAnnouncement(admin.id, id, edit);
    await updateAnnouncement(admin.id, id, { ...edit, body: "誤字修正" });
    expect((await notifications(customer.id, "announcement")).filter((n) => n.title === "メンテナンスのお知らせ")).toHaveLength(1);
    expect((await notifications(creator.id, "announcement")).some((n) => n.title === "メンテナンスのお知らせ")).toBe(false);
    expect((await listAnnouncements()).find((a) => a.id === id)).toMatchObject({ body: "誤字修正" });
    await deleteAnnouncement(admin.id, id);
    expect((await listAnnouncements()).some((a) => a.id === id)).toBe(false);
  });

  it("招待を一覧で確認・取り消しでき、取り消した招待は使えない", async () => {
    const u = await otherCustomer(7);
    const link = await createInvitation(admin.id, u.email!);
    const [row] = await listInvitations();
    expect(row).toMatchObject({ email: u.email, accepted_at: null, revoked_at: null });
    await revokeInvitation(admin.id, row!.id);
    await expect(revokeInvitation(admin.id, row!.id)).rejects.toMatchObject({ status: 409 });
    const token = new URL(link).searchParams.get("invite")!;
    await expect(applyAsCreator(u, { displayName: "招待", slug: "shoutai", dateOfBirth: "1990-01-01", agreeCreatorTerms: true, inviteToken: token }, {})).rejects.toMatchObject({ status: 422 });
    const again = new URL(await createInvitation(admin.id, u.email!)).searchParams.get("invite")!;
    await applyAsCreator(u, { displayName: "招待", slug: "shoutai", dateOfBirth: "1990-01-01", agreeCreatorTerms: true, inviteToken: again }, {});
    expect((await listInvitations())[0]!.accepted_at).not.toBeNull();
    expect(await maybeOne(await getDb(), "select 1 from public.creator_profiles where slug = 'shoutai'")).not.toBeNull();
  });

  it("通知設定が保存され、既読にした通知だけが既読になる", async () => {
    await updateNotificationPrefs(customer.id, { payment_succeeded: { email: false, push: true } });
    const prefs = (await getOwnProfile(customer.id))!.notification_prefs;
    expect(effectivePrefs(prefs, "payment_succeeded")).toEqual({ email: false, push: true });
    const unread = (await listNotifications(customer.id, 200)).filter((n) => !n.read_at);
    await markRead(customer.id, [unread[0]!.id]);
    const after = (await listNotifications(customer.id, 200)).filter((n) => !n.read_at);
    expect(after).toHaveLength(unread.length - 1);
  });
});
