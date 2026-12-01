import "server-only";
import { getDb, maybeOne, one, type Queryable } from "@/server/db";
import { Errors, PG_UNIQUE_VIOLATION, pgErrorCode } from "@/server/errors";
import { backSideRequired, isAdult, isRealDate, normalizeName, DOCUMENT_TYPES, type DocumentType } from "@/domain/identity";
import { jstDateString } from "@/domain/time";
import type { PlatformSettings } from "@/domain/settings";
import type { SessionUser } from "@/server/auth/session";
import { deletePrivateImage, processImage, readPrivateImage, storePrivateImage } from "@/server/providers/storage";
import { audit } from "./audit";
import { notify, notifyStaff } from "./notifications";
import { getSettings } from "./settings";
import { refreshCreatorVerification } from "./verification";

export type IdentityState = "none" | "submitted" | "approved" | "rejected";
export type IdentitySide = "front" | "back" | "selfie";

const MAX_SUBMISSIONS_PER_30_DAYS = 10;

export interface SubmitIdentityInput {
  documentType: DocumentType;
  legalName: string;
  dateOfBirth: string;
  front: Blob;
  back: Blob | null;
  selfie: Blob;
}

/** Stores the documents privately and puts them into the review queue. One open submission per member. */
export async function submitIdentity(user: SessionUser, input: SubmitIdentityInput, ipHash?: string): Promise<string> {
  const db = await getDb();
  const name = input.legalName.trim();
  if (!name || name.length > 60) throw Errors.invalid("氏名を入力してください", { fieldErrors: { legalName: "氏名を入力してください" } });
  if (!isRealDate(input.dateOfBirth)) throw Errors.invalid("生年月日を正しく入力してください", { fieldErrors: { dateOfBirth: "生年月日を正しく入力してください" } });
  if (!isAdult(input.dateOfBirth, jstDateString(new Date()))) throw Errors.forbidden("本サービスは18歳以上の方のみご利用いただけます");
  if (!(input.documentType in DOCUMENT_TYPES)) throw Errors.invalid("本人確認書類の種類を選択してください");
  const needsBack = backSideRequired(input.documentType);
  if (needsBack && !input.back) throw Errors.invalid("書類の裏面の画像を選択してください", { fieldErrors: { back: "裏面の画像を選択してください" } });
  // Never accept a back side that is not needed: on a My Number card it carries the individual number.
  if (!needsBack && input.back) throw Errors.invalid("この書類では裏面の画像は不要です。表面のみ提出してください");

  const profile = await one<{ identity_verified_at: Date | null }>(db, "select identity_verified_at from public.profiles where id = $1", [user.id]);
  if (profile.identity_verified_at) throw Errors.conflict("本人確認は既に完了しています");
  const recent = await one<{ n: number; open: number }>(
    db,
    `select count(*)::int as n, count(*) filter (where status = 'submitted')::int as open
     from public.identity_verifications where user_id = $1 and created_at > now() - interval '30 days'`,
    [user.id],
  );
  if (recent.open > 0) throw Errors.conflict("提出済みの書類を確認中です。結果をお待ちください");
  if (recent.n >= MAX_SUBMISSIONS_PER_30_DAYS) throw Errors.conflict("提出回数の上限に達しました。お問い合わせください");

  const sides: { side: IdentitySide; file: Blob; label: string }[] = [
    { side: "front", file: input.front, label: "書類の表面" },
    ...(needsBack && input.back ? [{ side: "back" as const, file: input.back, label: "書類の裏面" }] : []),
    { side: "selfie", file: input.selfie, label: "本人の顔写真" },
  ];
  const settings = await getSettings();
  const stored: Partial<Record<IdentitySide, string>> = {};
  try {
    for (const s of sides) {
      let image: { buffer: Buffer; width: number; height: number };
      try {
        // Validates the real format, re-encodes and strips EXIF (incl. GPS) before anything is stored.
        image = await processImage(s.file, { maxSize: 2000 });
      } catch (e) {
        throw Errors.invalid(`${s.label}：${e instanceof Error ? e.message : "画像を読み込めませんでした"}`, { fieldErrors: { [s.side]: e instanceof Error ? e.message : "画像を読み込めませんでした" } });
      }
      if (Math.min(image.width, image.height) < 300) {
        throw Errors.invalid(`${s.label}の画像が小さすぎます。文字や顔がはっきり読み取れる画像を選択してください`, { fieldErrors: { [s.side]: "画像が小さすぎます" } });
      }
      stored[s.side] = await storePrivateImage(user.id, image.buffer);
    }
    const id = await db.tx(async (q) => {
      const row = await one<{ id: string }>(
        q,
        `insert into public.identity_verifications (user_id, document_type, legal_name, date_of_birth, front_path, back_path, selfie_path, ip_hash)
         values ($1, $2, $3, $4::date, $5, $6, $7, $8) returning id`,
        [user.id, input.documentType, name, input.dateOfBirth, stored.front!, stored.back ?? null, stored.selfie!, ipHash ?? null],
      );
      await refreshOwnCreator(q, user.id, settings);
      return row.id;
    });
    await notifyStaff({ title: "本人確認書類が提出されました", body: `${user.nickname} さん`, link: "/admin/identity" });
    return id;
  } catch (e) {
    for (const path of Object.values(stored)) {
      // Never lose track of a document image: an orphan would escape the retention rules.
      await deletePrivateImage(path).catch(() => console.error("[identity] orphaned document image, delete manually:", path));
    }
    if (pgErrorCode(e) === PG_UNIQUE_VIOLATION) throw Errors.conflict("提出済みの書類を確認中です。結果をお待ちください");
    throw e;
  }
}

async function refreshOwnCreator(q: Queryable, userId: string, settings: PlatformSettings): Promise<void> {
  const creator = await maybeOne<{ id: string }>(q, "select id from public.creator_profiles where user_id = $1", [userId]);
  if (creator) await refreshCreatorVerification(q, creator.id, settings);
}

/** What the member sees about their own verification (never the document images). */
export async function getIdentityState(userId: string): Promise<{
  state: IdentityState;
  verifiedAt: Date | null;
  submittedAt: Date | null;
  documentType: string | null;
  rejectionReason: string | null;
}> {
  const db = await getDb();
  const row = await maybeOne<{ identity_verified_at: Date | null; status: string | null; document_type: string | null; rejection_reason: string | null; created_at: Date | null }>(
    db,
    `select p.identity_verified_at, i.status, i.document_type, i.rejection_reason, i.created_at
     from public.profiles p
     left join lateral (select * from public.identity_verifications x where x.user_id = p.id and x.status <> 'withdrawn' order by x.created_at desc limit 1) i on true
     where p.id = $1`,
    [userId],
  );
  const state: IdentityState = row?.identity_verified_at ? "approved" : row?.status === "submitted" ? "submitted" : row?.status === "rejected" ? "rejected" : "none";
  return {
    state,
    verifiedAt: row?.identity_verified_at ?? null,
    submittedAt: row?.created_at ?? null,
    documentType: row?.document_type ?? null,
    rejectionReason: state === "rejected" ? (row?.rejection_reason ?? null) : null,
  };
}

/** Optional gate for buyers (settings.requireCustomerIdentity). */
export async function assertCustomerIdentity(userId: string): Promise<void> {
  const settings = await getSettings();
  if (!settings.requireCustomerIdentity) return;
  const db = await getDb();
  const row = await maybeOne<{ ok: boolean }>(db, "select identity_verified_at is not null as ok from public.profiles where id = $1", [userId]);
  if (!row?.ok) throw Errors.forbidden("通話・予約のご利用には本人確認が必要です。マイページの「本人確認」からお手続きください");
}

// ---------------------------------------------------------------------------
// Review (staff)
// ---------------------------------------------------------------------------
export interface IdentityQueueRow {
  id: string;
  user_id: string;
  nickname: string;
  status: string;
  document_type: string;
  created_at: Date;
  reviewed_at: Date | null;
  reviewer: string | null;
  creator_slug: string | null;
}

export async function listIdentityQueue(status: "submitted" | "approved" | "rejected"): Promise<IdentityQueueRow[]> {
  const db = await getDb();
  return db.query<IdentityQueueRow>(
    `select i.id, i.user_id, pc.nickname, i.status, i.document_type, i.created_at, i.reviewed_at, rv.nickname as reviewer, c.slug as creator_slug
     from public.identity_verifications i
     join public.public_profile_cards pc on pc.id = i.user_id
     left join public.public_profile_cards rv on rv.id = i.reviewed_by
     left join public.creator_profiles c on c.user_id = i.user_id
     where i.status = $1
     order by case when i.status = 'submitted' then i.created_at end asc, i.reviewed_at desc nulls last limit 200`,
    [status],
  );
}

export async function getIdentityDetail(id: string) {
  const db = await getDb();
  const row = await maybeOne<{
    id: string;
    user_id: string;
    nickname: string;
    email: string | null;
    account_status: string;
    status: string;
    document_type: string;
    legal_name: string | null;
    date_of_birth: string | null;
    registered_dob: string | null;
    front_path: string | null;
    back_path: string | null;
    selfie_path: string | null;
    images_purged_at: Date | null;
    rejection_reason: string | null;
    created_at: Date;
    reviewed_at: Date | null;
    reviewer: string | null;
    creator_slug: string | null;
    display_name: string | null;
  }>(
    db,
    `select i.id, i.user_id, p.nickname, u.email, p.status as account_status, i.status, i.document_type, i.legal_name, i.date_of_birth,
            p.date_of_birth as registered_dob, i.front_path, i.back_path, i.selfie_path, i.images_purged_at, i.rejection_reason,
            i.created_at, i.reviewed_at, rv.nickname as reviewer, c.slug as creator_slug, c.display_name
     from public.identity_verifications i
     join public.profiles p on p.id = i.user_id
     join auth.users u on u.id = i.user_id
     left join public.public_profile_cards rv on rv.id = i.reviewed_by
     left join public.creator_profiles c on c.user_id = i.user_id
     where i.id = $1`,
    [id],
  );
  if (!row) return null;
  // The same person registering again (e.g. after a ban) is the main thing a reviewer must notice.
  const candidates = row.date_of_birth
    ? await db.query<{ user_id: string; nickname: string; status: string; legal_name: string | null }>(
        `select distinct on (p.id) p.id as user_id, p.nickname, p.status, i.legal_name
         from public.identity_verifications i join public.profiles p on p.id = i.user_id
         where i.date_of_birth = $1::date and i.user_id <> $2 and i.status in ('submitted', 'approved') and i.legal_name is not null
         order by p.id, i.created_at desc`,
        [row.date_of_birth, row.user_id],
      )
    : [];
  const target = normalizeName(row.legal_name ?? "");
  const duplicates = target ? candidates.filter((c) => normalizeName(c.legal_name ?? "") === target) : [];
  const history = await db.query<{ id: string; status: string; document_type: string; created_at: Date; rejection_reason: string | null }>(
    "select id, status, document_type, created_at, rejection_reason from public.identity_verifications where user_id = $1 and id <> $2 order by created_at desc limit 10",
    [row.user_id, id],
  );
  const { front_path, back_path, selfie_path, ...rest } = row;
  const sides = ([["front", front_path], ["back", back_path], ["selfie", selfie_path]] as const).filter(([, p]) => p !== null).map(([s]) => s);
  return { ...rest, sides: row.images_purged_at ? ([] as IdentitySide[]) : (sides as IdentitySide[]), duplicates, history };
}

/** Streams one document image to a reviewer. Every access is written to the audit log. */
export async function readIdentityImage(actorId: string, id: string, side: IdentitySide, ipHash?: string): Promise<{ data: Uint8Array; contentType: string }> {
  const db = await getDb();
  const row = await maybeOne<{ path: string | null; purged: boolean }>(
    db,
    `select ${side}_path as path, images_purged_at is not null as purged from public.identity_verifications where id = $1`,
    [id],
  );
  if (!row?.path || row.purged) throw Errors.notFound("画像が見つかりません");
  const image = await readPrivateImage(row.path);
  if (!image) throw Errors.notFound("画像が見つかりません");
  await audit(db, { actorId, action: "identity.view", targetType: "identity", targetId: id, details: { side }, ipHash });
  return image;
}

export async function reviewIdentity(
  actorId: string,
  id: string,
  input: { decision: "approved" | "rejected"; reason?: string | null; dateOfBirth?: string | null },
  ipHash?: string,
): Promise<void> {
  const db = await getDb();
  if (input.decision === "rejected" && !input.reason?.trim()) throw Errors.invalid("否認理由を入力してください");
  const settings = await getSettings();
  const result = await db.tx(async (q) => {
    const row = await maybeOne<{ id: string; user_id: string; status: string; date_of_birth: string | null }>(
      q,
      "select id, user_id, status, date_of_birth from public.identity_verifications where id = $1 for update",
      [id],
    );
    if (!row) throw Errors.notFound("申請が見つかりません");
    if (row.status !== "submitted") throw Errors.conflict("この申請は既に処理されています");
    if (row.user_id === actorId) throw Errors.forbidden("自分自身の本人確認は審査できません");
    if (input.decision === "approved") {
      // The reviewer types the date printed on the document; it becomes the authoritative date of birth.
      const dob = input.dateOfBirth ?? row.date_of_birth;
      if (!dob || !isRealDate(dob)) throw Errors.invalid("書類の生年月日を入力してください", { fieldErrors: { dateOfBirth: "生年月日を入力してください" } });
      if (!isAdult(dob, jstDateString(new Date()))) throw Errors.invalid("18歳未満のため承認できません。否認してアカウントの措置を行ってください", { fieldErrors: { dateOfBirth: "18歳未満です" } });
      await q.query(
        "update public.identity_verifications set status = 'approved', date_of_birth = $2::date, reviewed_by = $3, reviewed_at = now(), rejection_reason = null where id = $1",
        [id, dob, actorId],
      );
      await q.query("update public.profiles set date_of_birth = $2::date, identity_verified_at = now() where id = $1", [row.user_id, dob]);
    } else {
      await q.query(
        "update public.identity_verifications set status = 'rejected', reviewed_by = $2, reviewed_at = now(), rejection_reason = $3 where id = $1",
        [id, actorId, input.reason!.trim().slice(0, 500)],
      );
    }
    await refreshOwnCreator(q, row.user_id, settings);
    await audit(q, {
      actorId,
      action: `identity.${input.decision}`,
      targetType: "identity",
      targetId: id,
      details: { userId: row.user_id, reason: input.reason ?? null, dobCorrected: Boolean(input.dateOfBirth && input.dateOfBirth !== row.date_of_birth) },
      ipHash,
    });
    return { userId: row.user_id };
  });
  await notify({
    userId: result.userId,
    type: "verification_result",
    title: input.decision === "approved" ? "本人確認が完了しました" : "本人確認書類を確認できませんでした",
    body: input.decision === "approved" ? "ご提出ありがとうございました。" : `理由: ${input.reason ?? ""}\nお手数ですが、もう一度ご提出ください。`,
    link: "/mypage/verification",
  });
}

/** Withdraws a verification that turned out to be wrong (stolen document, shared account…). */
export async function revokeIdentity(actorId: string, userId: string, reason: string, ipHash?: string): Promise<void> {
  if (!reason.trim()) throw Errors.invalid("理由を入力してください");
  const db = await getDb();
  const settings = await getSettings();
  await db.tx(async (q) => {
    const rows = await q.query("update public.profiles set identity_verified_at = null where id = $1 and identity_verified_at is not null returning id", [userId]);
    if (rows.length === 0) throw Errors.conflict("このユーザーは本人確認済みではありません");
    await q.query(
      "update public.identity_verifications set status = 'rejected', rejection_reason = $2, reviewed_by = $3, reviewed_at = now() where user_id = $1 and status = 'approved'",
      [userId, reason.slice(0, 500), actorId],
    );
    await refreshOwnCreator(q, userId, settings);
    await audit(q, { actorId, action: "identity.revoke", targetType: "user", targetId: userId, details: { reason }, ipHash });
  });
  await notify({
    userId,
    type: "verification_result",
    title: "本人確認の再提出をお願いします",
    body: `理由: ${reason}`,
    link: "/mypage/verification",
  });
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------
async function purge(rows: { id: string; front_path: string | null; back_path: string | null; selfie_path: string | null }[]): Promise<number> {
  const db = await getDb();
  let purged = 0;
  for (const r of rows) {
    try {
      for (const path of [r.front_path, r.back_path, r.selfie_path]) if (path) await deletePrivateImage(path);
      await db.query(
        "update public.identity_verifications set front_path = null, back_path = null, selfie_path = null, images_purged_at = now() where id = $1",
        [r.id],
      );
      purged++;
    } catch (e) {
      // Keep the row: the next run tries again, so no document image is ever forgotten.
      console.error("[identity] purge failed", r.id, e instanceof Error ? e.message : "unknown");
    }
  }
  return purged;
}

/** Cron: deletes document images once the retention period after the decision has passed. */
export async function purgeExpiredIdentityImages(): Promise<number> {
  const settings = await getSettings();
  const db = await getDb();
  return purge(
    await db.query(
      `select id, front_path, back_path, selfie_path from public.identity_verifications
       where images_purged_at is null and status in ('approved', 'rejected', 'withdrawn')
         and reviewed_at < now() - make_interval(days => $1) limit 50`,
      [settings.identityImageRetentionDays],
    ),
  );
}

/** Account deletion: document images are removed immediately and the personal fields are cleared. */
export async function eraseIdentity(userId: string): Promise<void> {
  const db = await getDb();
  await db.query("update public.identity_verifications set status = 'withdrawn', reviewed_at = coalesce(reviewed_at, now()) where user_id = $1 and status = 'submitted'", [userId]);
  await purge(await db.query("select id, front_path, back_path, selfie_path from public.identity_verifications where user_id = $1 and images_purged_at is null", [userId]));
  await db.query("update public.identity_verifications set legal_name = null, date_of_birth = null, ip_hash = null where user_id = $1", [userId]);
}

export async function countOpenIdentity(): Promise<number> {
  const db = await getDb();
  return (await one<{ n: number }>(db, "select count(*)::int as n from public.identity_verifications where status = 'submitted'")).n;
}
