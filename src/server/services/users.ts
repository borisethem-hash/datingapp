import "server-only";
import { getDb, maybeOne } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";
import { isAdult, isRealDate } from "@/domain/identity";
import { jstDateString } from "@/domain/time";
import type { SessionUser } from "@/server/auth/session";
import { deleteStoredImage, processImage, storagePathFromUrl, storeImage } from "@/server/providers/storage";
import { getSettings } from "./settings";
import { terminateSession } from "./calls";
import { eraseIdentity } from "./identity";

export async function recordConsents(
  userId: string,
  input: { dateOfBirth: string; agreeTerms: boolean; agreePrivacy: boolean; confirmAdult: boolean },
  meta: { ipHash?: string; userAgent?: string | null },
): Promise<void> {
  if (!input.agreeTerms || !input.agreePrivacy) throw Errors.invalid("利用規約とプライバシーポリシーへの同意が必要です");
  if (!input.confirmAdult) throw Errors.invalid("18歳以上であることの確認が必要です");
  if (!isRealDate(input.dateOfBirth)) throw Errors.invalid("生年月日を正しく入力してください", { fieldErrors: { dateOfBirth: "生年月日を正しく入力してください" } });
  if (!isAdult(input.dateOfBirth, jstDateString(new Date()))) throw Errors.forbidden("本サービスは18歳以上の方のみご利用いただけます");
  const settings = await getSettings();
  const db = await getDb();
  await db.tx(async (q) => {
    await q.query(
      "update public.profiles set date_of_birth = $2::date, terms_accepted_at = now(), age_confirmed_at = now() where id = $1",
      [userId, input.dateOfBirth],
    );
    for (const [doc, version] of [
      ["terms", settings.termsVersion],
      ["privacy", settings.privacyVersion],
      ["age_18", settings.termsVersion],
    ] as const) {
      await q.query(
        "insert into public.legal_consents (user_id, document, version, ip_hash, user_agent) values ($1, $2, $3, $4, $5)",
        [userId, doc, version, meta.ipHash ?? null, meta.userAgent?.slice(0, 300) ?? null],
      );
    }
  });
}

export async function updateProfile(userId: string, input: { nickname: string; bio: string | null }): Promise<void> {
  const db = await getDb();
  await db.query("update public.profiles set nickname = $2, bio = $3 where id = $1", [userId, input.nickname, input.bio]);
}

/** Replaces the avatar. The previous file is removed from storage after the profile points at the new one. */
export async function updateAvatar(userId: string, file: Blob): Promise<string> {
  return saveAvatar(userId, await processAvatar(file));
}

export type ProcessedAvatar = Awaited<ReturnType<typeof processImage>>;

/** Validates and re-encodes an avatar (WebP, ≤512px, metadata stripped) without storing it. */
export function processAvatar(file: Blob): Promise<ProcessedAvatar> {
  return processImage(file, { maxSize: 512 });
}

/** Stores an already processed avatar and points the profile at it, removing the previous file. */
export async function saveAvatar(userId: string, processed: ProcessedAvatar): Promise<string> {
  const stored = await storeImage("avatars", userId, processed.buffer, processed.width, processed.height);
  const db = await getDb();
  let previous: string | null = null;
  try {
    const row = await maybeOne<{ old: string | null }>(
      db,
      `with prev as (select avatar_url as old from public.profiles where id = $1 for update)
       update public.profiles p set avatar_url = $2 from prev where p.id = $1 returning prev.old`,
      [userId, stored.url],
    );
    if (!row) throw Errors.notFound("プロフィールが見つかりません");
    previous = row.old;
  } catch (e) {
    await deleteStoredImage("avatars", stored.path).catch(() => {});
    throw e;
  }
  await removeOwnedAvatar(userId, previous);
  return stored.url;
}

export async function removeAvatar(userId: string): Promise<void> {
  const db = await getDb();
  const row = await maybeOne<{ old: string | null }>(
    db,
    `with prev as (select avatar_url as old from public.profiles where id = $1 for update)
     update public.profiles p set avatar_url = null from prev where p.id = $1 returning prev.old`,
    [userId],
  );
  await removeOwnedAvatar(userId, row?.old ?? null);
}

async function removeOwnedAvatar(userId: string, url: string | null): Promise<void> {
  const path = storagePathFromUrl("avatars", url);
  // Only ever delete objects inside this user's own folder.
  if (!path || (!path.startsWith(`${userId}/`) && !path.startsWith("demo/"))) return;
  await deleteStoredImage("avatars", path).catch((e) => {
    console.warn("[avatar] old file cleanup failed", e instanceof Error ? e.message : "unknown");
  });
}

export async function getOwnProfile(userId: string) {
  const db = await getDb();
  return maybeOne<{ nickname: string; bio: string | null; avatar_url: string | null; date_of_birth: string | null; notification_prefs: Record<string, { email?: boolean; push?: boolean }>; no_show_count: number; status: string }>(
    db,
    "select nickname, bio, avatar_url, date_of_birth, notification_prefs, no_show_count, status from public.profiles where id = $1",
    [userId],
  );
}

/**
 * Account deletion: personal data is anonymised and the login is removed. Transaction records
 * (payments, earnings, ledger, reviews) are retained in anonymised form for legal / accounting duties.
 */
export async function deleteAccount(user: SessionUser): Promise<void> {
  const db = await getDb();
  const pending = await maybeOne<{ n: number }>(
    db,
    "select count(*)::int as n from public.earnings e join public.creator_profiles c on c.id = e.creator_id where c.user_id = $1 and e.status in ('pending','held','available','processing')",
    [user.id],
  );
  if (pending && pending.n > 0) {
    throw Errors.conflict("未払いの報酬があるため退会できません。支払い完了後に再度お手続きください、またはお問い合わせください");
  }
  const live = await db.query<{ id: string }>(
    "select id from public.call_sessions where (customer_id = $1 or creator_user_id = $1) and status in ('requested','ringing','accepted','connecting','active','reconnecting')",
    [user.id],
  );
  for (const s of live) await terminateSession(s.id, { reason: "cancelled", actorId: user.id });
  const avatar = await maybeOne<{ avatar_url: string | null }>(db, "select avatar_url from public.profiles where id = $1", [user.id]);
  await db.tx(async (q) => {
    await q.query(
      `update public.profiles set status = 'deleted', nickname = '退会済みユーザー', avatar_url = null, bio = null,
              date_of_birth = null, identity_verified_at = null, deleted_at = now(), notification_prefs = '{}'::jsonb where id = $1`,
      [user.id],
    );
    await q.query("update public.creator_profiles set status = 'hidden' where user_id = $1", [user.id]);
    await q.query("update public.creator_status set status = 'offline' where creator_id in (select id from public.creator_profiles where user_id = $1)", [user.id]);
    await q.query(
      `update public.reservations set status = case when customer_id = $1 then 'cancelled_by_customer' else 'cancelled_by_creator' end,
              cancel_reason = '退会による自動キャンセル', cancelled_at = now()
       where (customer_id = $1 or creator_user_id = $1) and status in ('pending','confirmed')`,
      [user.id],
    );
    await q.query("delete from public.favorites where user_id = $1", [user.id]);
    await q.query("delete from public.push_subscriptions where user_id = $1", [user.id]);
    await q.query("delete from public.notifications where user_id = $1", [user.id]);
  });
  await removeOwnedAvatar(user.id, avatar?.avatar_url ?? null);
  await eraseIdentity(user.id);
  if (getEnv().demoMode) {
    const { demoDeleteAuthUser } = await import("@/server/auth/demo");
    await demoDeleteAuthUser(user.id);
  } else {
    const { supabaseAdmin } = await import("@/server/auth/supabase");
    // Soft delete keeps the auth row (FK target) but removes credentials and identities.
    await supabaseAdmin().auth.admin.deleteUser(user.id, true);
  }
}

export async function createSupportTicket(input: { userId: string | null; email: string; name: string | null; category: string; subject: string; body: string }): Promise<string> {
  const db = await getDb();
  const rows = await db.query<{ id: string }>(
    `insert into public.support_tickets (user_id, email, name, category, subject, body) values ($1, $2, $3, $4, $5, $6) returning id`,
    [input.userId, input.email, input.name, input.category, input.subject, input.body],
  );
  return rows[0]!.id;
}
