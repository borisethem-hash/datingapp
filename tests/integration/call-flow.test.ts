import { beforeAll, describe, expect, it } from "vitest";
import { getDb, one } from "@/server/db";
import {
  acceptCall,
  demoAuthorize,
  endCall,
  getCallView,
  issueMediaToken,
  recordVoiceEvent,
  requestCall,
  finalizeSession,
} from "@/server/services/calls";
import { refundPayment } from "@/server/services/payments";
import { releaseHeldEarnings, runPayouts, applyPayoutStatusById } from "@/server/services/earnings";
import { createReview } from "@/server/services/reviews";
import { blockUser, unblockUser } from "@/server/services/blocks";
import { demoCreator, demoCustomer, earningRow, ledgerSum, otherCustomer, paymentRow, sessionRow, setHumanOnline, userByEmail } from "./helpers";
import { DEMO_ACCOUNTS } from "@/server/demo/seed";

const ago = (s: number) => new Date(Date.now() - s * 1000);

describe("通話リクエスト〜決済確定〜報酬分配（E2E相当のサービス統合テスト）", () => {
  let customer: Awaited<ReturnType<typeof demoCustomer>>;
  let creator: Awaited<ReturnType<typeof demoCreator>>;
  let sessionId: string;

  beforeAll(async () => {
    await getDb();
    customer = await demoCustomer();
    creator = await demoCreator();
    await setHumanOnline(creator.creatorId);
  });

  it("通話リクエストで最大支払額が承認対象になる", async () => {
    const r = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 30 });
    sessionId = r.sessionId;
    expect(r.status).toBe("requested");
    expect(r.amount).toBe(9000);
    const p = await paymentRow(sessionId);
    expect(p.authorized_amount).toBe(9000);
  });

  it("同じ出品者への同時通話申し込みは排他制御で拒否される", async () => {
    const other = await otherCustomer(1);
    await expect(requestCall(other, { creatorId: creator.creatorId, maxMinutes: 10 })).rejects.toMatchObject({ code: "creator_busy" });
  });

  it("支払承認後に着信（ringing）になる", async () => {
    const r = await demoAuthorize(customer, sessionId, "approve");
    expect(r.status).toBe("ringing");
    // 重複した承認通知（Webhook重複相当）は状態を壊さない
    const again = await demoAuthorize(customer, sessionId, "approve");
    expect(again.status).toBe("ringing");
  });

  it("出品者以外は応答できない", async () => {
    const other = await otherCustomer(2);
    await expect(acceptCall(other, sessionId)).rejects.toMatchObject({ status: 403 });
  });

  it("出品者が応答すると接続待ちになり、参加者のみトークンを取得できる", async () => {
    const r = await acceptCall(creator, sessionId);
    expect(r.status).toBe("connecting");
    const t = await issueMediaToken(customer, sessionId);
    expect(t.role).toBe("customer");
    const other = await otherCustomer(3);
    await expect(issueMediaToken(other, sessionId)).rejects.toMatchObject({ status: 403 });
  });

  it("双方の音声接続で active、計測はサーバーのイベントから行う", async () => {
    const cIdentity = `customer:${customer.id}`;
    const crIdentity = `creator:${creator.id}`;
    await recordVoiceEvent({ sessionId, type: "audio_on", identity: cIdentity, connectionId: "c1", occurredAt: ago(700), source: "demo", externalId: "t:c1:on" });
    let r = await recordVoiceEvent({ sessionId, type: "audio_on", identity: crIdentity, connectionId: "k1", occurredAt: ago(700), source: "demo", externalId: "t:k1:on" });
    expect(r.status).toBe("active");
    // 重複イベントは無視
    r = await recordVoiceEvent({ sessionId, type: "audio_on", identity: crIdentity, connectionId: "k1", occurredAt: ago(700), source: "demo", externalId: "t:k1:on" });
    expect(r.duplicate).toBe(true);
    // 625秒後に双方切断（10分25秒）
    await recordVoiceEvent({ sessionId, type: "left", identity: cIdentity, connectionId: "c1", occurredAt: ago(75), source: "demo", externalId: "t:c1:left" });
    r = await recordVoiceEvent({ sessionId, type: "left", identity: crIdentity, connectionId: "k1", occurredAt: ago(75), source: "demo", externalId: "t:k1:left" });
    expect(r.status).toBe("reconnecting");
    // 知らないidentityのイベントは記録されない（無許可のルーム参加）
    const stranger = await otherCustomer(4);
    const x = await recordVoiceEvent({ sessionId, type: "audio_on", identity: `customer:${stranger.id}`, connectionId: "zz", occurredAt: ago(60), source: "demo", externalId: "t:zz" });
    expect(x.duplicate).toBe(false);
    const view = await getCallView(customer, sessionId, { sweep: false });
    expect(view.connectedSeconds).toBe(625);
  });

  it("終了すると実通話分のみ決済され（10分25秒→11分→3,300円）、報酬は85%", async () => {
    await endCall(customer, sessionId);
    const s = await sessionRow(sessionId);
    expect(s.status).toBe("completed");
    expect(s.billable_seconds).toBe(625);
    expect(s.billed_minutes).toBe(11);
    expect(s.final_amount).toBe(3300);
    const p = await paymentRow(sessionId);
    expect(p.status).toBe("captured");
    expect(p.captured_amount).toBe(3300);
    const e = await earningRow(sessionId);
    expect(e?.platform_fee).toBe(495);
    expect(e?.net_amount).toBe(2805);
    expect(e?.status).toBe("held");
  });

  it("二重終了・二重確定でも二重課金されない", async () => {
    const heldBefore = await ledgerSum(creator.creatorId, "held");
    await endCall(customer, sessionId);
    await finalizeSession(sessionId, { reason: "customer_ended", actorId: null });
    const p = await paymentRow(sessionId);
    expect(p.captured_amount).toBe(3300);
    expect(await ledgerSum(creator.creatorId, "held")).toBe(heldBefore);
    const db = await getDb();
    const n = await one<{ n: number }>(db, "select count(*)::int as n from public.earnings where call_session_id = $1", [sessionId]);
    expect(n.n).toBe(1);
  });

  it("レビューは1取引につき1件のみ", async () => {
    await createReview(customer, sessionId, 5, "楽しかったです");
    await expect(createReview(customer, sessionId, 4, "二回目")).rejects.toMatchObject({ status: 409 });
  });

  it("一部返金で出品者報酬が按分して取り消され、台帳の整合性が保たれる", async () => {
    const admin = await userByEmail(DEMO_ACCOUNTS.admin);
    const before = await ledgerSum(creator.creatorId, "held");
    const p = await paymentRow(sessionId);
    await refundPayment(admin.id, p.id, 1000, "テスト返金");
    const after = await paymentRow(sessionId);
    expect(after.refunded_amount).toBe(1000);
    expect(after.status).toBe("partially_refunded");
    const e = await earningRow(sessionId);
    expect(e?.reversed_amount).toBe(Math.floor((2805 * 1000) / 3300));
    expect(await ledgerSum(creator.creatorId, "held")).toBe(before - e!.reversed_amount);
    // 同じ状態からの二重返金は拒否（冪等性キー）
    await expect(refundPayment(admin.id, p.id, 5000, "超過")).rejects.toMatchObject({ status: 422 });
  });

  it("保留期間終了で支払可能 → 出金処理 → 支払済み（二重送金なし）", async () => {
    const db = await getDb();
    await db.query("update public.earnings set hold_until = now() - interval '1 minute' where call_session_id = $1", [sessionId]);
    expect(await releaseHeldEarnings()).toBeGreaterThan(0);
    const e = await earningRow(sessionId);
    expect(e?.status).toBe("available");
    const res = await runPayouts();
    expect(res.created).toBeGreaterThan(0);
    const again = await runPayouts();
    const payouts = await db.query<{ id: string; amount: number; status: string }>(
      "select id, amount, status from public.payouts where creator_id = $1 and status = 'processing'",
      [creator.creatorId],
    );
    expect(payouts).toHaveLength(1);
    expect(again.created).toBe(0);
    await applyPayoutStatusById(payouts[0]!.id, "paid", null);
    await applyPayoutStatusById(payouts[0]!.id, "paid", null);
    expect(await ledgerSum(creator.creatorId, "processing")).toBe(0);
    const total = await one<{ total: number }>(db, "select coalesce(sum(amount),0)::float8 as total from public.ledger_entries where creator_id = $1", [creator.creatorId]);
    const net = await one<{ total: number }>(db, "select coalesce(sum(net_amount),0)::float8 as total from public.earnings where creator_id = $1", [creator.creatorId]);
    // Ledger total across all buckets equals total accrued creator net (reversals are a bucket, not a deletion).
    expect(total.total).toBe(net.total);
  });

  it("ブロックすると通話申し込みができない", async () => {
    await blockUser(creator.id, customer.id);
    await expect(requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 10 })).rejects.toMatchObject({ status: 403 });
    await unblockUser(creator.id, customer.id);
  });
});

describe("同時着信の排他制御", () => {
  it("複数の購入者が同時に申し込んでも成立するのは1件だけ", async () => {
    const db = await getDb();
    const sakura = await one<{ id: string }>(db, "select id from public.creator_profiles where slug = 'sakura'");
    await setHumanOnline(sakura.id);
    const buyers = await Promise.all([otherCustomer(6), otherCustomer(7), otherCustomer(8)]);
    const results = await Promise.allSettled(buyers.map((b) => requestCall(b, { creatorId: sakura.id, maxMinutes: 10 })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect((r as PromiseRejectedResult).reason).toMatchObject({ code: "creator_busy" });
    }
    const live = await one<{ n: number }>(
      db,
      "select count(*)::int as n from public.call_sessions where creator_id = $1 and status in ('requested','ringing','accepted','connecting','active','reconnecting','ending')",
      [sakura.id],
    );
    expect(live.n).toBe(1);
  });

  it("DBの部分ユニークインデックスが最終防衛線として二重通話を拒否する", async () => {
    const db = await getDb();
    const s = await one<{ request_id: string; customer_id: string; creator_id: string; creator_user_id: string }>(
      db,
      "select request_id, customer_id, creator_id, creator_user_id from public.call_sessions where status = 'requested' limit 1",
    );
    const other = await otherCustomer(2);
    const req = await one<{ id: string }>(
      db,
      "insert into public.call_requests (customer_id, creator_id, kind, requested_max_minutes) values ($1, $2, 'instant', 10) returning id",
      [other.id, s.creator_id],
    );
    await expect(
      db.query(
        `insert into public.call_sessions (request_id, customer_id, creator_id, creator_user_id, status, price_per_minute, max_minutes, authorized_amount,
           fee_rate_bps, fee_rounding, payment_fee_bearer, payment_fee_rate_bps, hold_days)
         values ($1, $2, $3, $4, 'ringing', 300, 10, 3000, 1500, 'floor', 'platform', 360, 14)`,
        [req.id, other.id, s.creator_id, s.creator_user_id],
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });
});

describe("承認額の上限", () => {
  it("最大通話時間に達したらサーバー側で終了し、承認額を超えて請求しない", async () => {
    const customer = await otherCustomer(5);
    const creator = await demoCreator();
    await setHumanOnline(creator.creatorId);
    const r = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 5 });
    await demoAuthorize(customer, r.sessionId, "approve");
    await acceptCall(creator, r.sessionId);
    await recordVoiceEvent({ sessionId: r.sessionId, type: "audio_on", identity: `customer:${customer.id}`, connectionId: "c", occurredAt: ago(400), source: "demo", externalId: "l:c" });
    await recordVoiceEvent({ sessionId: r.sessionId, type: "audio_on", identity: `creator:${creator.id}`, connectionId: "k", occurredAt: ago(400), source: "demo", externalId: "l:k" });
    // keep both "alive" for the demo heartbeat check
    const { touchDemoHeartbeat } = await import("@/server/services/demo-voice");
    touchDemoHeartbeat(r.sessionId, "c");
    touchDemoHeartbeat(r.sessionId, "k");
    const view = await getCallView(customer, r.sessionId);
    expect(view.status).toBe("completed");
    const s = await sessionRow(r.sessionId);
    expect(s.end_reason).toBe("limit_reached");
    expect(s.billed_minutes).toBe(5);
    expect(s.final_amount).toBe(1500);
    const p = await paymentRow(r.sessionId);
    expect(p.captured_amount).toBeLessThanOrEqual(p.authorized_amount);
  });
});
