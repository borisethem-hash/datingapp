import { beforeAll, describe, expect, it } from "vitest";
import { getDb, type Queryable } from "@/server/db";
import { createReservation } from "@/server/services/reservations";
import { searchCreators, getCreatorBySlug } from "@/server/services/creators";
import { createReport } from "@/server/services/reports";
import { jstToUtc, addDays, jstDateString } from "@/domain/time";
import { demoCreator, demoCustomer, otherCustomer } from "./helpers";

/** Runs fn as a browser client would through Supabase (role authenticated / anon + JWT sub claim). */
async function asRole<T>(role: "authenticated" | "anon", userId: string | null, fn: (q: Queryable) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.tx(async (q) => {
    await q.query(`set local role ${role}`);
    if (userId) await q.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role })]);
    try {
      return await fn(q);
    } finally {
      await q.query("reset role");
    }
  });
}

describe("RLS（Supabase クライアントから見える範囲）", () => {
  let customerId: string;
  let otherId: string;

  beforeAll(async () => {
    await getDb();
    customerId = (await demoCustomer()).id;
    otherId = (await otherCustomer(1)).id;
  });

  it("匿名ユーザーは公開プロフィールを読めるが、個人情報テーブルは読めない", async () => {
    const creators = await asRole("anon", null, (q) => q.query("select id from public.creator_profiles"));
    expect(creators.length).toBeGreaterThan(0);
    const profiles = await asRole("anon", null, (q) => q.query("select id from public.profiles"));
    expect(profiles).toHaveLength(0);
    const payments = await asRole("anon", null, (q) => q.query("select id from public.payments"));
    expect(payments).toHaveLength(0);
  });

  it("ログインユーザーは自分の決済・プロフィールのみ参照できる", async () => {
    const own = await asRole("authenticated", customerId, (q) => q.query<{ customer_id: string }>("select customer_id from public.payments"));
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((r) => r.customer_id === customerId)).toBe(true);
    const profiles = await asRole("authenticated", customerId, (q) => q.query<{ id: string }>("select id from public.profiles"));
    expect(profiles.map((p) => p.id)).toEqual([customerId]);
  });

  it("公開カードビューには実名・メール・生年月日が含まれない", async () => {
    const cols = await asRole("authenticated", otherId, (q) => q.query<Record<string, unknown>>("select * from public.public_profile_cards limit 1"));
    expect(Object.keys(cols[0] ?? {}).sort()).toEqual(["avatar_url", "id", "nickname"]);
  });

  it("クライアントからの書き込み（不正な料金変更・決済改ざん）は拒否される", async () => {
    const creator = await demoCreator();
    await expect(
      asRole("authenticated", creator.id, (q) => q.query("update public.creator_profiles set price_per_minute = 10 where user_id = $1", [creator.id])),
    ).rejects.toThrow();
    await expect(
      asRole("authenticated", customerId, (q) => q.query("update public.payments set captured_amount = 0 where customer_id = $1", [customerId])),
    ).rejects.toThrow();
    await expect(
      asRole("authenticated", customerId, (q) =>
        q.query("insert into public.reviews (call_session_id, customer_id, creator_id, rating) values (gen_random_uuid(), $1, gen_random_uuid(), 5)", [customerId]),
      ),
    ).rejects.toThrow();
  });

  it("他ユーザーの通話・予約・通知は見えない", async () => {
    const calls = await asRole("authenticated", otherId, (q) =>
      q.query<{ customer_id: string; creator_user_id: string }>("select customer_id, creator_user_id from public.call_sessions"),
    );
    expect(calls.every((c) => c.customer_id === otherId || c.creator_user_id === otherId)).toBe(true);
    const notes = await asRole("authenticated", otherId, (q) => q.query<{ user_id: string }>("select user_id from public.notifications"));
    expect(notes.every((n) => n.user_id === otherId)).toBe(true);
    const ledger = await asRole("authenticated", otherId, (q) => q.query("select id from public.ledger_entries"));
    expect(ledger).toHaveLength(0);
  });

  it("台帳は追記専用（更新・削除できない）", async () => {
    const db = await getDb();
    await expect(db.query("update public.ledger_entries set amount = 1 where id = (select min(id) from public.ledger_entries)")).rejects.toThrow(/append-only/);
    await expect(db.query("delete from public.ledger_entries where id = (select min(id) from public.ledger_entries)")).rejects.toThrow(/append-only/);
  });
});

describe("予約の二重登録防止", () => {
  it("同じ枠への2件目の予約は拒否される（排他制約）", async () => {
    const db = await getDb();
    const creator = await demoCreator();
    // Next Monday 20:00 JST is inside mii's weekly schedule.
    let date = addDays(jstDateString(new Date()), 2);
    while (new Date(`${date}T12:00:00+09:00`).getUTCDay() !== 1) date = addDays(date, 1);
    await db.query("update public.platform_settings set settings = settings || '{\"reservationRequiresApproval\": false}'::jsonb where id = 1");
    const { invalidateSettingsCache } = await import("@/server/services/settings");
    invalidateSettingsCache();
    const start = jstToUtc(date, 20 * 60).toISOString();
    const a = await otherCustomer(3);
    const b = await otherCustomer(4);
    const results = await Promise.allSettled([
      createReservation(a, { creatorId: creator.creatorId, startAt: start, durationMinutes: 30 }),
      createReservation(b, { creatorId: creator.creatorId, startAt: start, durationMinutes: 30 }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: "slot_unavailable" });
  });
});

describe("公開検索・通報", () => {
  it("検索結果はURL条件どおりに絞り込まれ、公開済み出品者のみ", async () => {
    const all = await searchCreators({});
    expect(all.total).toBe(12);
    const online = await searchCreators({ onlineOnly: true });
    expect(online.items.every((c) => c.presence === "online")).toBe(true);
    const cheap = await searchCreators({ maxPrice: 200, sort: "price_asc" });
    expect(cheap.items.every((c) => c.pricePerMinute <= 200)).toBe(true);
    const love = await searchCreators({ category: "love" });
    expect(love.items.map((c) => c.slug)).toContain("sakura");
  });

  it("非公開の出品者ページは他人から見えない", async () => {
    const db = await getDb();
    await db.query("update public.creator_profiles set status = 'hidden' where slug = 'riko'");
    expect(await getCreatorBySlug("riko", null)).toBeNull();
    await db.query("update public.creator_profiles set status = 'approved' where slug = 'riko'");
    expect(await getCreatorBySlug("riko", null)).not.toBeNull();
  });

  it("通報は対象・通話に紐づいて保存される", async () => {
    const customer = await demoCustomer();
    const creator = await demoCreator();
    const id = await createReport(customer, { creatorId: creator.creatorId, category: "solicitation", detail: "外部SNSへの誘導" });
    expect(id).toBeTruthy();
    await expect(createReport(customer, { targetUserId: customer.id, category: "other" })).rejects.toMatchObject({ status: 422 });
  });
});
