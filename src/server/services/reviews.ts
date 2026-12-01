import "server-only";
import { getDb, maybeOne } from "@/server/db";
import { Errors, PG_UNIQUE_VIOLATION, pgErrorCode } from "@/server/errors";
import type { SessionUser } from "@/server/auth/session";
import { notify } from "./notifications";

/** Only the customer of a completed AND captured call may review it, once per call. */
export async function createReview(customer: SessionUser, sessionId: string, rating: number, body: string | null): Promise<void> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw Errors.invalid("評価は1〜5で選択してください");
  const db = await getDb();
  const s = await maybeOne<{ customer_id: string; creator_id: string; creator_user_id: string; status: string; payment_status: string | null; is_demo: boolean }>(
    db,
    `select s.customer_id, s.creator_id, s.creator_user_id, s.status, p.status as payment_status, s.is_demo
     from public.call_sessions s left join public.payments p on p.call_session_id = s.id where s.id = $1`,
    [sessionId],
  );
  if (!s || s.customer_id !== customer.id) throw Errors.notFound("通話が見つかりません");
  if (s.status !== "completed" || !["captured", "partially_refunded"].includes(s.payment_status ?? "")) {
    throw Errors.forbidden("レビューは通話が完了し、決済が確定した後に投稿できます");
  }
  try {
    await db.tx(async (q) => {
      await q.query(
        `insert into public.reviews (call_session_id, customer_id, creator_id, rating, body, is_demo)
         values ($1, $2, $3, $4, $5, $6)`,
        [sessionId, customer.id, s.creator_id, rating, body?.trim().slice(0, 1000) || null, s.is_demo],
      );
      await refreshRating(q, s.creator_id);
    });
  } catch (e) {
    if (pgErrorCode(e) === PG_UNIQUE_VIOLATION) throw Errors.conflict("この通話のレビューは投稿済みです");
    throw e;
  }
  await notify({ userId: s.creator_user_id, type: "review_posted", title: "新しいレビューが投稿されました", body: `評価 ${rating} / 5`, link: "/creator/reviews" });
}

export async function refreshRating(q: { query: (t: string, p?: (string | number | boolean | null)[]) => Promise<unknown[]> }, creatorId: string): Promise<void> {
  await q.query(
    `update public.creator_profiles c set
       rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.reviews r where r.creator_id = c.id and r.status = 'published'), 0),
       rating_count = (select count(*) from public.reviews r where r.creator_id = c.id and r.status = 'published')
     where c.id = $1`,
    [creatorId],
  );
}

export async function setReviewVisibility(reviewId: string, status: "published" | "hidden"): Promise<string> {
  const db = await getDb();
  return db.tx(async (q) => {
    const rows = await q.query<{ creator_id: string }>("update public.reviews set status = $2 where id = $1 returning creator_id", [reviewId, status]);
    const r = rows[0];
    if (!r) throw Errors.notFound("レビューが見つかりません");
    await refreshRating(q, r.creator_id);
    return r.creator_id;
  });
}

export async function listHiddenReviews() {
  const db = await getDb();
  return db.query<{ id: string; rating: number; body: string | null; created_at: Date; updated_at: Date; creator_name: string; creator_slug: string; nickname: string; customer_id: string }>(
    `select r.id, r.rating, r.body, r.created_at, r.updated_at, c.display_name as creator_name, c.slug as creator_slug, pc.nickname, r.customer_id
     from public.reviews r join public.creator_profiles c on c.id = r.creator_id join public.public_profile_cards pc on pc.id = r.customer_id
     where r.status = 'hidden' order by r.updated_at desc limit 200`,
  );
}

export async function listOwnReviews(userId: string) {
  const db = await getDb();
  return db.query<{ id: string; rating: number; body: string | null; status: string; created_at: Date; creator_name: string; creator_slug: string }>(
    `select r.id, r.rating, r.body, r.status, r.created_at, c.display_name as creator_name, c.slug as creator_slug
     from public.reviews r join public.creator_profiles c on c.id = r.creator_id
     where r.customer_id = $1 order by r.created_at desc`,
    [userId],
  );
}

export async function listCreatorReviews(creatorId: string) {
  const db = await getDb();
  return db.query<{ id: string; rating: number; body: string | null; status: string; created_at: Date; nickname: string; customer_id: string }>(
    `select r.id, r.rating, r.body, r.status, r.created_at, pc.nickname, r.customer_id
     from public.reviews r join public.public_profile_cards pc on pc.id = r.customer_id
     where r.creator_id = $1 order by r.created_at desc`,
    [creatorId],
  );
}
