import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { getDb, one, type Db } from "@/server/db";
import { hashPassword, verifyPassword } from "@/server/crypto";
import { loadSessionUser } from "@/server/auth/session";
import { getCreatorBySlug, listNewCreators } from "@/server/services/creators";
import { listIdentityQueue, readIdentityImage, reviewIdentity } from "@/server/services/identity";
import { reviewCreatorProfile } from "@/server/services/verification";
import { DEFAULT_SETTINGS } from "@/domain/settings";
import { removeTestAccounts, seedTestAccounts, TEST_EMAILS, type SeedDeps } from "../../scripts/lib/test-accounts.mts";
import { TEST_PASSWORD } from "../../scripts/lib/test-accounts-data.mts";

/** The seeding script, run against the embedded database with the demo storage tables standing in for Supabase. */
function demoDeps(db: Db): SeedDeps {
  const storeMedia = async (table: "demo_media" | "demo_private_media", data: Buffer) =>
    (await one<{ id: string }>(db, `insert into public.${table} (content_type, data) values ('image/webp', $1) returning id`, [new Uint8Array(data)])).id;
  return {
    db: db as unknown as SeedDeps["db"],
    async ensureAuthUser(email, password, nickname) {
      const found = await db.query<{ id: string }>("select id from auth.users where lower(email) = lower($1)", [email]);
      if (found[0]) {
        await db.query("update auth.users set encrypted_password = $2 where id = $1", [found[0].id, await hashPassword(password)]);
        return { id: found[0].id, created: false };
      }
      const row = await one<{ id: string }>(
        db,
        `insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data)
         values ($1, $2, now(), jsonb_build_object('nickname', $3::text)) returning id`,
        [email, await hashPassword(password), nickname],
      );
      return { id: row.id, created: true };
    },
    async deleteAuthUser(id, soft) {
      if (soft) await db.query("update auth.users set deleted_at = now(), email = 'deleted+' || id || '@invalid.local' where id = $1", [id]);
      else await db.query("delete from auth.users where id = $1", [id]);
    },
    async uploadPublic(_bucket, _owner, webp) {
      const id = await storeMedia("demo_media", webp);
      return { path: `demo/${id}`, url: `/api/media/${id}` };
    },
    async uploadPrivate(_owner, webp) {
      return `demo/${await storeMedia("demo_private_media", webp)}`;
    },
    async removePublic(_bucket, paths) {
      for (const p of paths) await db.query("delete from public.demo_media where id = $1", [p.replace(/^demo\//, "")]);
    },
    async removePrivate(paths) {
      for (const p of paths) await db.query("delete from public.demo_private_media where id = $1", [p.replace(/^demo\//, "")]);
    },
    pathFromUrl(_bucket, url) {
      const m = /^\/api\/media\/([0-9a-f-]{36})$/.exec(url ?? "");
      return m ? `demo/${m[1]}` : null;
    },
    async render(svg) {
      const { data, info } = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
      return { data, width: info.width, height: info.height };
    },
    log: () => undefined,
  };
}

const settings = { termsVersion: DEFAULT_SETTINGS.termsVersion, privacyVersion: DEFAULT_SETTINGS.privacyVersion };
let db: Db;
let ids: Map<number, string>;

/** Query with array / optional parameters (the app types only allow scalar parameters). */
async function row<T>(text: string, params: unknown[]): Promise<T> {
  const rows = await (db as unknown as SeedDeps["db"]).query<T>(text, params);
  if (!rows[0]) throw new Error("no row");
  return rows[0];
}

async function session(n: number) {
  return { ...(await loadSessionUser(ids.get(n)!))!, aal: null, mfaEnrolled: false };
}
async function slugOf(n: number) {
  return (await row<{ slug: string }>("select slug from public.creator_profiles where user_id = $1", [ids.get(n)])).slug;
}
async function counts() {
  return row<{ images: number; categories: number; schedules: number; consents: number; identity: number; avatars: number }>(
    `select (select count(*)::int from public.creator_images i join public.creator_profiles c on c.id = i.creator_id where c.user_id = any($1::uuid[])) as images,
            (select count(*)::int from public.creator_categories x join public.creator_profiles c on c.id = x.creator_id where c.user_id = any($1::uuid[])) as categories,
            (select count(*)::int from public.creator_schedules x join public.creator_profiles c on c.id = x.creator_id where c.user_id = any($1::uuid[])) as schedules,
            (select count(*)::int from public.legal_consents where user_id = any($1::uuid[])) as consents,
            (select count(*)::int from public.identity_verifications where user_id = any($1::uuid[])) as identity,
            (select count(*)::int from public.demo_media) as avatars`,
    [[...ids.values()]],
  );
}

beforeAll(async () => {
  db = await getDb();
  ids = await seedTestAccounts(demoDeps(db), settings);
});

describe("テスト用アカウント（test1〜test10@gmail.com）", () => {
  it("10件作成され、パスワードは password でログインでき、役割が正しい", async () => {
    expect(ids.size).toBe(10);
    for (const email of TEST_EMAILS) {
      const row = await one<{ encrypted_password: string }>(db, "select encrypted_password from auth.users where email = $1", [email]);
      expect(await verifyPassword(TEST_PASSWORD, row.encrypted_password)).toBe(true);
    }
    const admin = await session(10);
    expect(admin.roles).toContain("admin");
    expect((await session(7)).roles).toEqual(["customer"]);
    const creator = await session(1);
    expect(creator.roles).toContain("creator");
    expect(creator.identityVerified).toBe(true);
    expect(creator.avatarUrl).toMatch(/^\/api\/media\//);
    expect(creator.termsAccepted).toBe(true);
  });

  it("出品者 test1〜test5 は本人確認済みとして一覧と詳細に表示され、審査待ちの test6 は表示されない", async () => {
    const listed = (await listNewCreators(50, null)).map((c) => c.slug);
    for (const n of [1, 2, 3, 4, 5]) expect(listed).toContain(await slugOf(n));
    expect(listed).not.toContain(await slugOf(6));
    // "yui" and "sakura" are taken by demo creators here, so the script picked another URL.
    expect(await slugOf(1)).toBe("yui-test1");
    expect(await slugOf(3)).toBe("mio");
    const detail = (await getCreatorBySlug("mio", null))!;
    expect(detail).toMatchObject({ verified: true, pricePerMinute: 500 });
    expect(detail.categories.map((c) => c.slug).sort()).toEqual(["relationships", "work"]);
    expect(detail.notes).toContain("【テスト】");
  });

  it("test6 の本人確認書類とプロフィールは、管理者 test10 が審査して公開できる", async () => {
    const admin = await session(10);
    const queued = (await listIdentityQueue("submitted")).find((r) => r.user_id === ids.get(6));
    expect(queued).toBeTruthy();
    const front = await readIdentityImage(admin.id, queued!.id, "front", undefined);
    expect((await sharp(Buffer.from(front.data)).metadata()).format).toBe("webp");
    await reviewIdentity(admin.id, queued!.id, { decision: "approved" });
    const creatorId = (await row<{ id: string }>("select id from public.creator_profiles where user_id = $1", [ids.get(6)])).id;
    await reviewCreatorProfile(admin.id, creatorId, "approved", null);
    expect((await listNewCreators(50, null)).map((c) => c.slug)).toContain(await slugOf(6));
  });

  it("もう一度実行しても重複せず、審査の結果は保たれる", async () => {
    const before = await counts();
    await seedTestAccounts(demoDeps(db), settings);
    expect(await counts()).toEqual(before);
    expect(before).toMatchObject({ images: 6, categories: 12, consents: 10 * 3 + 6, identity: 6 });
    expect((await listNewCreators(50, null)).map((c) => c.slug)).toContain(await slugOf(6));
  });

  it("--remove で、アカウントと画像がすべて削除される", async () => {
    const mediaBefore = (await one<{ n: number }>(db, "select count(*)::int as n from public.demo_media", [])).n;
    const { deleted, closed } = await removeTestAccounts(demoDeps(db));
    // test10 reviewed test6 above: its entries in the append-only audit log must stay, so the account is
    // closed and anonymised instead of deleted (no login, no admin role, no profile data).
    expect(closed).toEqual(["test10@gmail.com"]);
    expect(deleted.sort()).toEqual(TEST_EMAILS.filter((e) => e !== "test10@gmail.com").sort());
    expect((await (db as unknown as SeedDeps["db"]).query("select 1 from auth.users where email = any($1::text[])", [TEST_EMAILS])).length).toBe(0);
    const admin = await row<{ status: string; nickname: string; roles: number }>(
      "select status, nickname, (select count(*)::int from public.user_roles r where r.user_id = p.id and r.role = 'admin') as roles from public.profiles p where id = $1",
      [ids.get(10)],
    );
    expect(admin).toEqual({ status: "deleted", nickname: "退会済みユーザー", roles: 0 });
    // 10 avatars + 6 portraits
    expect((await one<{ n: number }>(db, "select count(*)::int as n from public.demo_media", [])).n).toBe(mediaBefore - 16);
  });
});
