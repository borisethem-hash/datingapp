/**
 * Creates (or refreshes) the test accounts test1@gmail.com … test10@gmail.com, and removes them again.
 * Database, auth and storage access are passed in, so the same code runs against Supabase (CLI) and
 * against the embedded test database (tests/integration/test-accounts.test.ts).
 *
 * What a run does — the same rows the app itself writes:
 *  - test1–test5: creators with an approved profile, reviewed ID document, categories, weekly schedule
 *    and a portrait → listed publicly. They can go online once Stripe / LiveKit and a payout account exist.
 *  - test6: creator applicant whose profile and ID document wait for the operator's review.
 *  - test7–test9: members (customers).
 *  - test10: administrator (an authenticator app must be registered at /admin/mfa on first login).
 * No calls, payments or reviews are invented: those come from real test calls.
 */
import { TEST_ACCOUNTS, TEST_NOTE, TEST_PASSWORD, avatarSvg, portraitSvg, sampleDocumentSvg, type TestAccount } from "./test-accounts-data.mts";

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}
export interface SeedDb extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
}

export interface SeedDeps {
  db: SeedDb;
  /** Creates the auth user (e-mail confirmed) or resets the password of an existing one. Returns its id. */
  ensureAuthUser(email: string, password: string, nickname: string): Promise<{ id: string; created: boolean }>;
  /** Deletes the auth user; profiles and everything owned by them cascade. `soft` keeps the row (FK target). */
  deleteAuthUser(id: string, soft: boolean): Promise<void>;
  /** Public image (avatars / creator-images). Returns the storage path and the public URL. */
  uploadPublic(bucket: "avatars" | "creator-images", ownerId: string, webp: Buffer): Promise<{ path: string; url: string }>;
  /** Private image (identity documents). Returns the storage path. */
  uploadPrivate(ownerId: string, webp: Buffer): Promise<string>;
  removePublic(bucket: "avatars" | "creator-images", paths: string[]): Promise<void>;
  removePrivate(paths: string[]): Promise<void>;
  /** Storage path of a public URL produced by uploadPublic (null for anything else). */
  pathFromUrl(bucket: "avatars" | "creator-images", url: string | null): string | null;
  /** SVG → WebP. */
  render(svg: string): Promise<{ data: Buffer; width: number; height: number }>;
  log(line: string): void;
}

export interface SeedSettings {
  termsVersion: string;
  privacyVersion: string;
}

export const TEST_EMAILS = TEST_ACCOUNTS.map((a) => a.email);

async function one<T>(q: Queryable, text: string, params: unknown[]): Promise<T> {
  const rows = await q.query<T>(text, params);
  if (!rows[0]) throw new Error(`no row: ${text.slice(0, 60)}`);
  return rows[0];
}

export async function seedTestAccounts(deps: SeedDeps, settings: SeedSettings): Promise<Map<number, string>> {
  const { db } = deps;
  const ids = new Map<number, string>();
  const categories = new Map(
    (await db.query<{ id: string; slug: string }>("select id, slug from public.categories where is_active")).map((c) => [c.slug, c.id]),
  );

  // Auth users first: the admin reviews the creators, so its id is needed below.
  for (const a of TEST_ACCOUNTS) {
    const { id, created } = await deps.ensureAuthUser(a.email, TEST_PASSWORD, a.nickname);
    ids.set(a.n, id);
    deps.log(`${created ? "created " : "updated "} ${a.email}  (${a.nickname} / ${a.role})`);
  }
  const adminId = ids.get(10)!;

  for (const a of TEST_ACCOUNTS) {
    const userId = ids.get(a.n)!;
    await seedProfile(deps, a, userId, settings);
    if (a.role === "admin") await grantRole(db, userId, "admin");
    if (a.creator) await seedCreator(deps, a, userId, adminId, categories, settings);
  }
  return ids;
}

async function seedProfile(deps: SeedDeps, a: TestAccount, userId: string, settings: SeedSettings): Promise<void> {
  const { db } = deps;
  const old = await one<{ avatar_url: string | null }>(db, "select avatar_url from public.profiles where id = $1", [userId]);
  const avatar = await deps.render(avatarSvg(a.look));
  const stored = await deps.uploadPublic("avatars", userId, avatar.data);
  await db.tx(async (q) => {
    await q.query(
      `update public.profiles set nickname = $2, bio = $3, avatar_url = $4, date_of_birth = $5::date,
              terms_accepted_at = coalesce(terms_accepted_at, now()), age_confirmed_at = coalesce(age_confirmed_at, now()),
              status = 'active', suspended_until = null
       where id = $1`,
      [userId, a.nickname, a.bio, stored.url, a.dateOfBirth],
    );
    for (const [doc, version] of [
      ["terms", settings.termsVersion],
      ["privacy", settings.privacyVersion],
      ["age_18", settings.termsVersion],
    ] as const) {
      await q.query(
        `insert into public.legal_consents (user_id, document, version, user_agent)
         select $1, $2, $3, 'test-accounts script'
         where not exists (select 1 from public.legal_consents where user_id = $1 and document = $2)`,
        [userId, doc, version],
      );
    }
  });
  const oldPath = deps.pathFromUrl("avatars", old.avatar_url);
  if (oldPath && oldPath !== stored.path) await deps.removePublic("avatars", [oldPath]).catch(() => undefined);
}

async function grantRole(q: Queryable, userId: string, role: "admin" | "creator"): Promise<void> {
  const rows = await q.query("insert into public.user_roles (user_id, role) values ($1, $2) on conflict do nothing returning role", [userId, role]);
  if (rows.length > 0) {
    await q.query(
      `insert into public.audit_logs (actor_id, action, target_type, target_id, details)
       values (null, 'role.grant', 'user', $1, jsonb_build_object('role', $2::text, 'via', 'test-accounts script'))`,
      [userId, role],
    );
  }
}

async function seedCreator(
  deps: SeedDeps,
  a: TestAccount,
  userId: string,
  adminId: string,
  categories: Map<string, string>,
  settings: SeedSettings,
): Promise<void> {
  const c = a.creator!;
  const { db } = deps;
  const approved = c.state === "approved";

  const existing = await db.query<{ id: string }>("select id from public.creator_profiles where user_id = $1", [userId]);
  const taken = await db.query<{ user_id: string }>("select user_id from public.creator_profiles where slug = $1", [c.slug]);
  const slug = taken[0] && taken[0].user_id !== userId ? `${c.slug}-test${a.n}` : c.slug;

  const creatorId = await db.tx(async (q) => {
    let id = existing[0]?.id;
    if (!id) {
      // New creator: profile state, verification and status rows exactly as the app's review flow leaves them.
      const row = await one<{ id: string }>(
        q,
        `insert into public.creator_profiles (user_id, slug, display_name, price_per_minute, status, reviewed_by, reviewed_at, approved_at)
         values ($1, $2, $3, $4, $5, $6, case when $7 then now() end, case when $7 then now() end) returning id`,
        [userId, slug, c.displayName, c.price, approved ? "approved" : "pending_review", approved ? adminId : null, approved],
      );
      id = row.id;
      await q.query("insert into public.creator_status (creator_id, status) values ($1, 'offline')", [id]);
      await q.query(
        `insert into public.verifications (creator_id, user_id, status, identity_status, age_verified, profile_review_status, provider, verified_at, reviewed_by)
         values ($1, $2, $3, $3, $4, $5, 'document', case when $4 then now() end, $6)`,
        [id, userId, approved ? "verified" : "pending", approved, approved ? "approved" : "pending", approved ? adminId : null],
      );
      await q.query(
        `insert into public.legal_consents (user_id, document, version, user_agent) values ($1, 'creator_terms', $2, 'test-accounts script')`,
        [userId, settings.termsVersion],
      );
    }
    await grantRole(q, userId, "creator");
    await q.query(
      `update public.creator_profiles set display_name = $2, catchphrase = $3, introduction = $4, topics = $5,
              available_hours_note = $6, notes = $7, price_per_minute = $8, accepts_reservations = true, uses_ai_content = false
       where id = $1`,
      [id, c.displayName, c.catchphrase, c.introduction, c.topics, c.hours, TEST_NOTE, c.price],
    );
    await q.query("delete from public.creator_categories where creator_id = $1", [id]);
    for (const slugName of c.categories) {
      const categoryId = categories.get(slugName);
      if (categoryId) await q.query("insert into public.creator_categories (creator_id, category_id) values ($1, $2)", [id, categoryId]);
    }
    await q.query("delete from public.creator_schedules where creator_id = $1 and kind = 'weekly'", [id]);
    for (const [day, from, to] of c.schedule) {
      await q.query(
        "insert into public.creator_schedules (creator_id, kind, day_of_week, start_minute, end_minute) values ($1, 'weekly', $2, $3, $4)",
        [id, day, from * 60, to * 60],
      );
    }
    return id;
  });

  // Portrait: replace the previous one.
  const oldImages = await db.query<{ storage_path: string }>("select storage_path from public.creator_images where creator_id = $1", [creatorId]);
  const portrait = await deps.render(portraitSvg(a.look));
  const stored = await deps.uploadPublic("creator-images", creatorId, portrait.data);
  await db.tx(async (q) => {
    await q.query("delete from public.creator_images where creator_id = $1", [creatorId]);
    await q.query(
      "insert into public.creator_images (creator_id, storage_path, url, width, height, sort_order, is_ai_generated) values ($1, $2, $3, $4, $5, 0, false)",
      [creatorId, stored.path, stored.url, portrait.width, portrait.height],
    );
  });
  const stale = oldImages.map((r) => r.storage_path).filter((p) => p !== stored.path && !p.startsWith("demo-static/"));
  if (stale.length) await deps.removePublic("creator-images", stale).catch(() => undefined);

  // Identity document: reviewed and approved for public creators; submitted and waiting for the applicant.
  const doc = await db.query<{ status: string }>(
    "select status from public.identity_verifications where user_id = $1 and status <> 'withdrawn' order by created_at desc limit 1",
    [userId],
  );
  if (doc.length === 0) {
    if (approved) {
      await db.tx(async (q) => {
        await q.query(
          `insert into public.identity_verifications (user_id, status, document_type, date_of_birth, reviewed_by, reviewed_at, images_purged_at)
           values ($1, 'approved', 'drivers_license', $2::date, $3, now(), now())`,
          [userId, a.dateOfBirth, adminId],
        );
        await q.query("update public.profiles set identity_verified_at = coalesce(identity_verified_at, now()) where id = $1", [userId]);
      });
    } else {
      const front = await deps.render(sampleDocumentSvg(a.look));
      const selfie = await deps.render(portraitSvg(a.look));
      const frontPath = await deps.uploadPrivate(userId, front.data);
      const selfiePath = await deps.uploadPrivate(userId, selfie.data);
      await db.query(
        `insert into public.identity_verifications (user_id, status, document_type, legal_name, date_of_birth, front_path, selfie_path)
         values ($1, 'submitted', 'passport', 'テスト 莉奈', $2::date, $3, $4)`,
        [userId, a.dateOfBirth, frontPath, selfiePath],
      );
    }
  }
  deps.log(`  creator /creators/${slug}  ${approved ? "公開中（本人確認済み）" : "審査待ち（プロフィール・本人確認書類）"}`);
}

/**
 * Removes the test accounts and their images. Accounts that already have calls, payments, reports or
 * reviews cannot be deleted without losing those records: they are anonymised and closed instead
 * (the same as a member deleting their account).
 */
export async function removeTestAccounts(deps: SeedDeps): Promise<{ deleted: string[]; closed: string[] }> {
  const { db } = deps;
  const users = await db.query<{ id: string; email: string; avatar_url: string | null }>(
    `select u.id, u.email, p.avatar_url from auth.users u left join public.profiles p on p.id = u.id
     where lower(u.email) = any($1::text[])`,
    [TEST_EMAILS],
  );
  const deleted: string[] = [];
  const closed: string[] = [];
  for (const u of users) {
    const images = await db.query<{ storage_path: string }>(
      "select i.storage_path from public.creator_images i join public.creator_profiles c on c.id = i.creator_id where c.user_id = $1",
      [u.id],
    );
    const docs = await db.query<{ front_path: string | null; back_path: string | null; selfie_path: string | null }>(
      "select front_path, back_path, selfie_path from public.identity_verifications where user_id = $1",
      [u.id],
    );
    const avatar = deps.pathFromUrl("avatars", u.avatar_url);
    const publicImages = images.map((r) => r.storage_path).filter((p) => !p.startsWith("demo-static/"));
    const privateImages = docs.flatMap((d) => [d.front_path, d.back_path, d.selfie_path]).filter((p): p is string => !!p);
    if (avatar) await deps.removePublic("avatars", [avatar]).catch(() => undefined);
    if (publicImages.length) await deps.removePublic("creator-images", publicImages).catch(() => undefined);
    if (privateImages.length) await deps.removePrivate(privateImages).catch(() => undefined);
    try {
      await deps.deleteAuthUser(u.id, false);
      deleted.push(u.email);
    } catch (e) {
      deps.log(`${u.email}: has records that must be kept (${e instanceof Error ? e.message : "delete failed"}); closed and anonymised instead`);
      await db.tx(async (q) => {
        await q.query(
          `update public.profiles set status = 'deleted', nickname = '退会済みユーザー', avatar_url = null, bio = null,
                  date_of_birth = null, identity_verified_at = null, deleted_at = now() where id = $1`,
          [u.id],
        );
        await q.query("update public.creator_profiles set status = 'hidden' where user_id = $1", [u.id]);
        await q.query("update public.creator_status set status = 'offline' where creator_id in (select id from public.creator_profiles where user_id = $1)", [u.id]);
        await q.query("delete from public.creator_images where creator_id in (select id from public.creator_profiles where user_id = $1)", [u.id]);
        await q.query("delete from public.user_roles where user_id = $1 and role in ('admin', 'moderator')", [u.id]);
        await q.query(
          "update public.identity_verifications set front_path = null, back_path = null, selfie_path = null, images_purged_at = now() where user_id = $1",
          [u.id],
        );
      });
      await deps.deleteAuthUser(u.id, true);
      closed.push(u.email);
    }
  }
  return { deleted, closed };
}
