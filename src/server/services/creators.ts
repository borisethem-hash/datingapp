import "server-only";
import { getDb, maybeOne, one, type SqlParam } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors, PG_UNIQUE_VIOLATION, pgErrorCode } from "@/server/errors";
import { validatePrice } from "@/domain/pricing";
import { presenceSql, type Presence } from "./presence";
import { missingCallService, payoutAccountReady } from "./readiness";
import { getSettings } from "./settings";
import { deleteStoredImage, processImage, storeImage } from "@/server/providers/storage";

export interface CreatorCard {
  id: string;
  slug: string;
  displayName: string;
  catchphrase: string | null;
  pricePerMinute: number;
  ratingAvg: number;
  ratingCount: number;
  callCount: number;
  imageUrl: string | null;
  categories: { slug: string; name: string }[];
  presence: Presence;
  verified: boolean;
  reservable: boolean;
  usesAiContent: boolean;
  isDemo: boolean;
  isFavorite: boolean;
  createdAt: Date;
}

export type CreatorSort = "recommended" | "rating" | "popular" | "new" | "price_asc";

export interface CreatorSearch {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  onlineOnly?: boolean;
  reservable?: boolean;
  sort?: CreatorSort;
  page?: number;
  perPage?: number;
  viewerId?: string | null;
}

interface CardRow {
  id: string;
  slug: string;
  display_name: string;
  catchphrase: string | null;
  price_per_minute: number;
  rating_avg: number;
  rating_count: number;
  call_count: number;
  image_url: string | null;
  categories: { slug: string; name: string }[] | null;
  presence: Presence;
  verified: boolean;
  reservable: boolean;
  uses_ai_content: boolean;
  is_demo: boolean;
  is_favorite: boolean;
  created_at: Date;
}

function toCard(r: CardRow): CreatorCard {
  return {
    id: r.id,
    slug: r.slug,
    displayName: r.display_name,
    catchphrase: r.catchphrase,
    pricePerMinute: r.price_per_minute,
    ratingAvg: Number(r.rating_avg),
    ratingCount: r.rating_count,
    callCount: r.call_count,
    imageUrl: r.image_url,
    categories: r.categories ?? [],
    presence: r.presence,
    verified: r.verified,
    reservable: r.reservable,
    usesAiContent: r.uses_ai_content,
    isDemo: r.is_demo,
    isFavorite: r.is_favorite,
    createdAt: r.created_at,
  };
}

/** Publicly listable creators: approved profile + verified identity + active account (+ demo isolation). */
function baseCardSql(viewerParam: string, demoParam: string): string {
  return `
    select c.id, c.slug, c.display_name, c.catchphrase, c.introduction, c.topics, c.price_per_minute,
           c.rating_avg, c.rating_count, c.call_count, c.created_at, c.uses_ai_content, c.is_demo,
           (select i.url from public.creator_images i where i.creator_id = c.id order by i.sort_order, i.created_at limit 1) as image_url,
           (select json_agg(json_build_object('slug', cat.slug, 'name', cat.name) order by cat.sort_order)
              from public.creator_categories cc join public.categories cat on cat.id = cc.category_id
              where cc.creator_id = c.id and cat.is_active) as categories,
           ${presenceSql()} as presence,
           true as verified,
           (c.accepts_reservations and exists (select 1 from public.creator_schedules s where s.creator_id = c.id and s.is_available)) as reservable,
           (${viewerParam}::uuid is not null and exists (select 1 from public.favorites f where f.user_id = ${viewerParam}::uuid and f.creator_id = c.id)) as is_favorite
    from public.creator_profiles c
    join public.verifications v on v.creator_id = c.id and v.status = 'verified'
    join public.profiles p on p.id = c.user_id and p.status = 'active'
    left join public.creator_status cs on cs.creator_id = c.id
    where c.status = 'approved' and (${demoParam}::boolean or c.is_demo = false)
      and (${viewerParam}::uuid is null or not exists (
        select 1 from public.blocks bl
        where (bl.blocker_id = ${viewerParam}::uuid and bl.blocked_id = c.user_id)
           or (bl.blocker_id = c.user_id and bl.blocked_id = ${viewerParam}::uuid)))`;
}

export async function searchCreators(s: CreatorSearch): Promise<{ items: CreatorCard[]; total: number; page: number; perPage: number }> {
  const db = await getDb();
  const perPage = Math.min(Math.max(s.perPage ?? 20, 1), 60);
  const page = Math.max(s.page ?? 1, 1);
  const params: SqlParam[] = [s.viewerId ?? null, getEnv().demoMode];
  const where: string[] = [];
  if (s.q && s.q.trim()) {
    params.push(s.q.trim().toLowerCase().slice(0, 50));
    const p = `$${params.length}`;
    where.push(
      `(position(${p} in lower(b.display_name)) > 0 or position(${p} in lower(coalesce(b.catchphrase,''))) > 0
        or position(${p} in lower(coalesce(b.introduction,''))) > 0 or position(${p} in lower(coalesce(b.topics,''))) > 0)`,
    );
  }
  if (s.category) {
    params.push(s.category);
    where.push(`exists (select 1 from public.creator_categories cc join public.categories cat on cat.id = cc.category_id
                        where cc.creator_id = b.id and cat.slug = $${params.length})`);
  }
  if (s.minPrice !== undefined) {
    params.push(s.minPrice);
    where.push(`b.price_per_minute >= $${params.length}`);
  }
  if (s.maxPrice !== undefined) {
    params.push(s.maxPrice);
    where.push(`b.price_per_minute <= $${params.length}`);
  }
  if (s.onlineOnly) where.push(`b.presence = 'online'`);
  if (s.reservable) where.push(`b.reservable`);
  const order: Record<CreatorSort, string> = {
    recommended: `case b.presence when 'online' then 0 when 'busy' then 1 when 'away' then 2 else 3 end, b.rating_avg desc, b.call_count desc, b.created_at desc`,
    rating: `b.rating_avg desc, b.rating_count desc, b.created_at desc`,
    popular: `b.call_count desc, b.rating_count desc, b.created_at desc`,
    new: `b.created_at desc`,
    price_asc: `b.price_per_minute asc, b.rating_avg desc`,
  };
  const whereSql = where.length ? `where ${where.join(" and ")}` : "";
  params.push(perPage, (page - 1) * perPage);
  const rows = await db.query<CardRow & { total: number }>(
    `with b as (${baseCardSql("$1", "$2")})
     select b.*, count(*) over ()::int as total from b ${whereSql}
     order by ${order[s.sort ?? "recommended"]}, b.id
     limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return { items: rows.map(toCard), total: rows[0]?.total ?? 0, page, perPage };
}

export async function listOnlineCreators(limit: number, viewerId: string | null) {
  return (await searchCreators({ onlineOnly: true, sort: "rating", perPage: limit, viewerId })).items;
}

export async function listPopularCreators(limit: number, viewerId: string | null) {
  return (await searchCreators({ sort: "popular", perPage: limit, viewerId })).items;
}

export async function listNewCreators(limit: number, viewerId: string | null) {
  return (await searchCreators({ sort: "new", perPage: limit, viewerId })).items;
}

export async function listFavoriteCreators(userId: string): Promise<CreatorCard[]> {
  const db = await getDb();
  const rows = await db.query<CardRow>(
    `with b as (${baseCardSql("$1", "$2")})
     select b.* from b join public.favorites f on f.creator_id = b.id and f.user_id = $1
     order by f.created_at desc`,
    [userId, getEnv().demoMode],
  );
  return rows.map(toCard);
}

// ---------------------------------------------------------------------------
// Profile page
// ---------------------------------------------------------------------------
export interface CreatorDetail extends CreatorCard {
  userId: string;
  introduction: string | null;
  topics: string | null;
  availableHoursNote: string | null;
  notes: string | null;
  aiDisclosure: string | null;
  images: { id: string; url: string; width: number | null; height: number | null; isAiGenerated: boolean }[];
  weekly: { dayOfWeek: number; startMinute: number; endMinute: number }[];
  lastActiveAt: Date | null;
  totalCallSeconds: number;
  status: string;
  isPublic: boolean;
  acceptsReservations: boolean;
  /** Payment, voice and payout account are ready, so a call could really be started. */
  callable: boolean;
  blockedByViewer: boolean;
  blockedViewer: boolean;
}

export async function getCreatorBySlug(slug: string, viewer: { id: string; isStaff: boolean } | null): Promise<CreatorDetail | null> {
  const db = await getDb();
  const row = await maybeOne<
    CardRow & {
      user_id: string;
      introduction: string | null;
      topics: string | null;
      available_hours_note: string | null;
      notes: string | null;
      ai_disclosure: string | null;
      last_active_at: Date | null;
      total_call_seconds: number;
      status: string;
      verification_status: string | null;
      account_status: string;
      accepts_reservations: boolean;
      blocked_by_viewer: boolean;
      blocked_viewer: boolean;
    }
  >(
    db,
    `select c.*, ${presenceSql()} as presence,
            ($2::uuid is not null and exists (select 1 from public.blocks b where b.blocker_id = $2::uuid and b.blocked_id = c.user_id)) as blocked_by_viewer,
            ($2::uuid is not null and exists (select 1 from public.blocks b where b.blocker_id = c.user_id and b.blocked_id = $2::uuid)) as blocked_viewer, coalesce(v.status, 'unverified') as verification_status,
            v.status = 'verified' as verified, p.status as account_status,
            (c.accepts_reservations and exists (select 1 from public.creator_schedules s where s.creator_id = c.id and s.is_available)) as reservable,
            ($2::uuid is not null and exists (select 1 from public.favorites f where f.user_id = $2::uuid and f.creator_id = c.id)) as is_favorite,
            null::text as image_url,
            (select json_agg(json_build_object('slug', cat.slug, 'name', cat.name) order by cat.sort_order)
               from public.creator_categories cc join public.categories cat on cat.id = cc.category_id
               where cc.creator_id = c.id and cat.is_active) as categories
     from public.creator_profiles c
     join public.profiles p on p.id = c.user_id
     left join public.verifications v on v.creator_id = c.id
     left join public.creator_status cs on cs.creator_id = c.id
     where c.slug = $1 and ($3::boolean or c.is_demo = false)`,
    [slug, viewer?.id ?? null, getEnv().demoMode],
  );
  if (!row) return null;
  const isPublic = row.status === "approved" && row.verification_status === "verified" && row.account_status === "active";
  const isOwner = viewer?.id === row.user_id;
  if (!isPublic && !isOwner && !viewer?.isStaff) return null;

  const [images, weekly] = await Promise.all([
    db.query<{ id: string; url: string; width: number | null; height: number | null; is_ai_generated: boolean }>(
      "select id, url, width, height, is_ai_generated from public.creator_images where creator_id = $1 order by sort_order, created_at",
      [row.id],
    ),
    db.query<{ day_of_week: number; start_minute: number; end_minute: number }>(
      `select day_of_week, start_minute, end_minute from public.creator_schedules
       where creator_id = $1 and kind = 'weekly' and is_available order by day_of_week, start_minute`,
      [row.id],
    ),
  ]);
  return {
    ...toCard({ ...row, image_url: images[0]?.url ?? null }),
    userId: row.user_id,
    introduction: row.introduction,
    topics: row.topics,
    availableHoursNote: row.available_hours_note,
    notes: row.notes,
    aiDisclosure: row.ai_disclosure,
    images: images.map((i) => ({ id: i.id, url: i.url, width: i.width, height: i.height, isAiGenerated: i.is_ai_generated })),
    weekly: weekly.map((w) => ({ dayOfWeek: w.day_of_week, startMinute: w.start_minute, endMinute: w.end_minute })),
    lastActiveAt: row.last_active_at,
    totalCallSeconds: Number(row.total_call_seconds),
    status: row.status,
    isPublic,
    acceptsReservations: row.accepts_reservations,
    callable: isPublic && missingCallService() === null && (await payoutAccountReady(db, row.id)),
    blockedByViewer: row.blocked_by_viewer,
    blockedViewer: row.blocked_viewer,
  };
}

export async function getCreatorPublicById(creatorId: string) {
  const db = await getDb();
  return maybeOne<{
    id: string;
    user_id: string;
    slug: string;
    display_name: string;
    price_per_minute: number;
    status: string;
    verification_status: string | null;
    account_status: string;
    accepts_reservations: boolean;
    image_url: string | null;
    is_demo: boolean;
  }>(
    db,
    `select c.id, c.user_id, c.slug, c.display_name, c.price_per_minute, c.status, c.accepts_reservations, c.is_demo,
            v.status as verification_status, p.status as account_status,
            (select i.url from public.creator_images i where i.creator_id = c.id order by i.sort_order limit 1) as image_url
     from public.creator_profiles c
     join public.profiles p on p.id = c.user_id
     left join public.verifications v on v.creator_id = c.id
     where c.id = $1 and ($2::boolean or c.is_demo = false)`,
    [creatorId, getEnv().demoMode],
  );
}

export async function listReviews(creatorId: string, page = 1, perPage = 10) {
  const db = await getDb();
  const rows = await db.query<{ id: string; rating: number; body: string | null; created_at: Date; nickname: string; is_demo: boolean; total: number }>(
    `select r.id, r.rating, r.body, r.created_at, pc.nickname, r.is_demo, count(*) over ()::int as total
     from public.reviews r join public.public_profile_cards pc on pc.id = r.customer_id
     where r.creator_id = $1 and r.status = 'published' and ($4::boolean or r.is_demo = false)
     order by r.created_at desc limit $2 offset $3`,
    [creatorId, perPage, (page - 1) * perPage, getEnv().demoMode],
  );
  return { items: rows, total: rows[0]?.total ?? 0 };
}

export async function listCategories() {
  const db = await getDb();
  return db.query<{ id: string; slug: string; name: string; description: string | null; icon: string | null; sort_order: number; is_active: boolean }>(
    "select id, slug, name, description, icon, sort_order, is_active from public.categories where is_active order by sort_order, name",
  );
}

export async function getCategory(slug: string) {
  const db = await getDb();
  return maybeOne<{ id: string; slug: string; name: string; description: string | null }>(
    db,
    "select id, slug, name, description from public.categories where slug = $1 and is_active",
    [slug],
  );
}

// ---------------------------------------------------------------------------
// Creator self-management
// ---------------------------------------------------------------------------
export interface CreatorProfileInput {
  displayName: string;
  slug: string;
  catchphrase: string | null;
  introduction: string | null;
  topics: string | null;
  availableHoursNote: string | null;
  notes: string | null;
  acceptsReservations: boolean;
  usesAiContent: boolean;
  aiDisclosure: string | null;
  categoryIds: string[];
}

export async function getOwnCreatorProfile(creatorId: string) {
  const db = await getDb();
  const profile = await one<{
    id: string;
    slug: string;
    display_name: string;
    catchphrase: string | null;
    introduction: string | null;
    topics: string | null;
    available_hours_note: string | null;
    notes: string | null;
    price_per_minute: number;
    status: string;
    review_note: string | null;
    accepts_reservations: boolean;
    uses_ai_content: boolean;
    ai_disclosure: string | null;
  }>(db, "select * from public.creator_profiles where id = $1", [creatorId]);
  const categories = await db.query<{ category_id: string }>(
    "select category_id from public.creator_categories where creator_id = $1",
    [creatorId],
  );
  const images = await db.query<{ id: string; url: string; sort_order: number; is_ai_generated: boolean }>(
    "select id, url, sort_order, is_ai_generated from public.creator_images where creator_id = $1 order by sort_order, created_at",
    [creatorId],
  );
  return { profile, categoryIds: categories.map((c) => c.category_id), images };
}

export async function updateCreatorProfile(creatorId: string, input: CreatorProfileInput): Promise<void> {
  const db = await getDb();
  try {
    await db.tx(async (q) => {
      const current = await one<{ status: string }>(q, "select status from public.creator_profiles where id = $1 for update", [creatorId]);
      // Significant edits to an approved profile stay live; rejected profiles go back to review on save.
      const nextStatus = current.status === "rejected" ? "pending_review" : current.status;
      await q.query(
        `update public.creator_profiles set display_name = $2, slug = $3, catchphrase = $4, introduction = $5, topics = $6,
                available_hours_note = $7, notes = $8, accepts_reservations = $9, uses_ai_content = $10, ai_disclosure = $11,
                status = $12
         where id = $1`,
        [
          creatorId,
          input.displayName,
          input.slug,
          input.catchphrase,
          input.introduction,
          input.topics,
          input.availableHoursNote,
          input.notes,
          input.acceptsReservations,
          input.usesAiContent,
          input.usesAiContent ? input.aiDisclosure : null,
          nextStatus,
        ],
      );
      await q.query("delete from public.creator_categories where creator_id = $1", [creatorId]);
      for (const categoryId of input.categoryIds.slice(0, 5)) {
        await q.query(
          `insert into public.creator_categories (creator_id, category_id)
           select $1, id from public.categories where id = $2 and is_active on conflict do nothing`,
          [creatorId, categoryId],
        );
      }
    });
  } catch (e) {
    if (pgErrorCode(e) === PG_UNIQUE_VIOLATION) throw Errors.conflict("このURL（スラッグ）は既に使われています");
    throw e;
  }
}

/** Price change. Existing reservations / calls keep their snapshot price. */
export async function updateCreatorPrice(creatorId: string, price: number): Promise<void> {
  const settings = await getSettings();
  const err = validatePrice(price, settings);
  if (err) throw Errors.invalid(err);
  const db = await getDb();
  await db.query("update public.creator_profiles set price_per_minute = $2 where id = $1", [creatorId, price]);
}

export const MAX_CREATOR_IMAGES = 15;

export async function addCreatorImage(creatorId: string, file: File, isAiGenerated: boolean): Promise<void> {
  const db = await getDb();
  const count = await one<{ n: number }>(db, "select count(*)::int as n from public.creator_images where creator_id = $1", [creatorId]);
  if (count.n >= MAX_CREATOR_IMAGES) throw Errors.invalid(`画像は最大${MAX_CREATOR_IMAGES}枚までです`);
  const processed = await processImage(file);
  const stored = await storeImage("creator-images", creatorId, processed.buffer, processed.width, processed.height);
  try {
    await db.tx(async (q) => {
      await q.query("select id from public.creator_profiles where id = $1 for update", [creatorId]);
      const again = await one<{ n: number; max: number }>(
        q,
        "select count(*)::int as n, coalesce(max(sort_order), -1)::int as max from public.creator_images where creator_id = $1",
        [creatorId],
      );
      if (again.n >= MAX_CREATOR_IMAGES) throw Errors.invalid(`画像は最大${MAX_CREATOR_IMAGES}枚までです`);
      await q.query(
        `insert into public.creator_images (creator_id, storage_path, url, width, height, sort_order, is_ai_generated)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [creatorId, stored.path, stored.url, stored.width, stored.height, again.max + 1, isAiGenerated],
      );
    });
  } catch (e) {
    // Don't leave an orphaned file in Storage when the row could not be saved (e.g. limit race).
    await deleteStoredImage("creator-images", stored.path).catch(() => {});
    throw e;
  }
}

export async function deleteCreatorImage(creatorId: string, imageId: string): Promise<void> {
  const db = await getDb();
  const row = await maybeOne<{ storage_path: string }>(
    db,
    "delete from public.creator_images where id = $1 and creator_id = $2 returning storage_path",
    [imageId, creatorId],
  );
  if (!row) throw Errors.notFound("画像が見つかりません");
  await deleteStoredImage("creator-images", row.storage_path);
}

export async function reorderCreatorImages(creatorId: string, orderedIds: string[]): Promise<void> {
  const db = await getDb();
  await db.tx(async (q) => {
    let i = 0;
    for (const id of orderedIds) {
      await q.query("update public.creator_images set sort_order = $3 where id = $1 and creator_id = $2", [id, creatorId, i++]);
    }
  });
}

export async function getCreatorSchedules(creatorId: string) {
  const db = await getDb();
  return db.query<{ id: string; kind: "weekly" | "date"; day_of_week: number | null; date: string | null; start_minute: number; end_minute: number; is_available: boolean }>(
    `select id, kind, day_of_week, date, start_minute, end_minute, is_available from public.creator_schedules
     where creator_id = $1 and (kind = 'weekly' or date >= (now() at time zone 'Asia/Tokyo')::date)
     order by kind desc, day_of_week, date, start_minute`,
    [creatorId],
  );
}

export async function replaceWeeklySchedule(creatorId: string, windows: { dayOfWeek: number; startMinute: number; endMinute: number }[]): Promise<void> {
  for (const w of windows) {
    if (w.endMinute <= w.startMinute) throw Errors.invalid("終了時刻は開始時刻より後にしてください");
  }
  const db = await getDb();
  await db.tx(async (q) => {
    await q.query("delete from public.creator_schedules where creator_id = $1 and kind = 'weekly'", [creatorId]);
    for (const w of windows.slice(0, 50)) {
      await q.query(
        `insert into public.creator_schedules (creator_id, kind, day_of_week, start_minute, end_minute, is_available)
         values ($1, 'weekly', $2, $3, $4, true)`,
        [creatorId, w.dayOfWeek, w.startMinute, w.endMinute],
      );
    }
  });
}

export async function addDateOverride(creatorId: string, o: { date: string; startMinute: number; endMinute: number; isAvailable: boolean }): Promise<void> {
  if (o.endMinute <= o.startMinute) throw Errors.invalid("終了時刻は開始時刻より後にしてください");
  const db = await getDb();
  await db.query(
    `insert into public.creator_schedules (creator_id, kind, date, start_minute, end_minute, is_available)
     values ($1, 'date', $2::date, $3, $4, $5)`,
    [creatorId, o.date, o.startMinute, o.endMinute, o.isAvailable],
  );
}

export async function deleteSchedule(creatorId: string, scheduleId: string): Promise<void> {
  const db = await getDb();
  await db.query("delete from public.creator_schedules where id = $1 and creator_id = $2", [scheduleId, creatorId]);
}

export async function toggleFavorite(userId: string, creatorId: string): Promise<boolean> {
  const db = await getDb();
  return db.tx(async (q) => {
    const removed = await q.query("delete from public.favorites where user_id = $1 and creator_id = $2 returning creator_id", [userId, creatorId]);
    if (removed.length > 0) {
      await q.query("update public.creator_profiles set favorite_count = greatest(favorite_count - 1, 0) where id = $1", [creatorId]);
      return false;
    }
    const exists = await maybeOne(q, "select 1 from public.creator_profiles where id = $1", [creatorId]);
    if (!exists) throw Errors.notFound("出品者が見つかりません");
    await q.query("insert into public.favorites (user_id, creator_id) values ($1, $2)", [userId, creatorId]);
    await q.query("update public.creator_profiles set favorite_count = favorite_count + 1 where id = $1", [creatorId]);
    return true;
  });
}
