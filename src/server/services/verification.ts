import "server-only";
import { getDb, maybeOne, one, type Queryable } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors, PG_UNIQUE_VIOLATION, pgErrorCode } from "@/server/errors";
import { randomToken, sha256 } from "@/server/crypto";
import { getPaymentProvider } from "@/server/providers/payments";
import { sendEmail } from "@/server/providers/email";
import type { SessionUser } from "@/server/auth/session";
import { audit } from "./audit";
import { notify, notifyStaff } from "./notifications";
import { getSettings } from "./settings";
import { combineIdentity, isAdult, type IdentityStatus } from "@/domain/identity";
import { jstDateString } from "@/domain/time";
import type { PlatformSettings } from "@/domain/settings";

export type VerificationStatus = IdentityStatus;

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  unverified: "未確認",
  pending: "確認中",
  verified: "本人確認済み",
  rejected: "否認",
  requires_action: "追加情報が必要",
};

// ---------------------------------------------------------------------------
// Creator application / invitation
// ---------------------------------------------------------------------------
export interface CreatorApplication {
  displayName: string;
  slug: string;
  dateOfBirth: string;
  agreeCreatorTerms: boolean;
  inviteToken?: string | null;
}

export async function applyAsCreator(user: SessionUser, input: CreatorApplication, meta: { ipHash?: string; userAgent?: string | null }): Promise<string> {
  const settings = await getSettings();
  if (user.creatorId) throw Errors.conflict("既に出品者として登録されています");
  if (!input.agreeCreatorTerms) throw Errors.invalid("出品者利用規約への同意が必要です");
  if (!isAdult(input.dateOfBirth, jstDateString(new Date()))) throw Errors.invalid("出品者として登録できるのは18歳以上の方のみです");
  const db = await getDb();
  let invitationId: string | null = null;
  if (input.inviteToken) {
    const inv = await maybeOne<{ id: string; email: string }>(
      db,
      "select id, email from public.creator_invitations where token_hash = $1 and accepted_at is null and revoked_at is null and expires_at > now()",
      [sha256(input.inviteToken)],
    );
    if (!inv) throw Errors.invalid("招待リンクが無効か、有効期限が切れています");
    if (user.email && inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw Errors.forbidden("招待されたメールアドレスでログインしてください");
    }
    invitationId = inv.id;
  } else if (!settings.publicCreatorSignup) {
    throw Errors.forbidden("現在、出品者の一般募集は行っていません（招待制）");
  }
  try {
    return await db.tx(async (q) => {
      const creator = await one<{ id: string }>(
        q,
        `insert into public.creator_profiles (user_id, slug, display_name, price_per_minute, status, is_demo)
         values ($1, $2, $3, $4, 'draft', $5) returning id`,
        [user.id, input.slug, input.displayName, settings.defaultPricePerMinute, getEnv().demoMode && user.isDemo],
      );
      await q.query("insert into public.creator_status (creator_id) values ($1)", [creator.id]);
      await q.query(
        "insert into public.verifications (creator_id, user_id, status, provider) values ($1, $2, 'unverified', $3)",
        [creator.id, user.id, getEnv().demoMode ? "demo" : settings.identityMethod === "stripe" ? "stripe_connect" : "document"],
      );
      await q.query("insert into public.user_roles (user_id, role) values ($1, 'creator') on conflict do nothing", [user.id]);
      // A date of birth confirmed from an ID document is never overwritten by a self-declared one.
      await q.query("update public.profiles set date_of_birth = $2::date where id = $1 and identity_verified_at is null", [user.id, input.dateOfBirth]);
      await q.query(
        "insert into public.legal_consents (user_id, document, version, ip_hash, user_agent) values ($1, 'creator_terms', $2, $3, $4)",
        [user.id, settings.termsVersion, meta.ipHash ?? null, meta.userAgent?.slice(0, 300) ?? null],
      );
      if (invitationId) {
        const used = await q.query(
          "update public.creator_invitations set accepted_at = now(), accepted_by = $2 where id = $1 and accepted_at is null and revoked_at is null returning id",
          [invitationId, user.id],
        );
        if (used.length === 0) throw Errors.conflict("この招待リンクは既に使用されています");
      }
      // Members who already verified their identity do not have to do it again.
      await refreshCreatorVerification(q, creator.id, settings);
      return creator.id;
    });
  } catch (e) {
    if (pgErrorCode(e) === PG_UNIQUE_VIOLATION) throw Errors.conflict("このURL（スラッグ）は既に使われています");
    throw e;
  }
}

export async function submitForReview(creatorId: string): Promise<"pending_review" | "approved"> {
  const db = await getDb();
  const settings = await getSettings();
  const c = await one<{ status: string; introduction: string | null; images: number; categories: number }>(
    db,
    `select c.status, c.introduction,
            (select count(*)::int from public.creator_images i where i.creator_id = c.id) as images,
            (select count(*)::int from public.creator_categories cc where cc.creator_id = c.id) as categories
     from public.creator_profiles c where c.id = $1`,
    [creatorId],
  );
  if (!["draft", "rejected"].includes(c.status)) throw Errors.conflict("現在の状態では審査を申請できません");
  if (c.images < 1) throw Errors.invalid("プロフィール画像を1枚以上登録してください");
  if (!c.introduction || c.introduction.length < 20) throw Errors.invalid("自己紹介を20文字以上入力してください");
  if (c.categories < 1) throw Errors.invalid("カテゴリーを1つ以上選択してください");
  if (!settings.requireCreatorReview) {
    // Operator disabled manual profile review: approve immediately (identity verification is still required to go public).
    await db.query(
      "update public.creator_profiles set status = 'approved', review_note = null, reviewed_at = now(), approved_at = coalesce(approved_at, now()) where id = $1",
      [creatorId],
    );
    await db.query("update public.verifications set profile_review_status = 'approved' where creator_id = $1", [creatorId]);
    return "approved";
  }
  await db.query("update public.creator_profiles set status = 'pending_review', review_note = null where id = $1", [creatorId]);
  await db.query("update public.verifications set profile_review_status = 'pending' where creator_id = $1", [creatorId]);
  const who = await maybeOne<{ display_name: string }>(db, "select display_name from public.creator_profiles where id = $1", [creatorId]);
  await notifyStaff({ title: "出品者プロフィールの審査申請があります", body: `${who?.display_name ?? ""} さん`, link: "/admin/creators" });
  return "pending_review";
}

export async function listInvitations() {
  const db = await getDb();
  return db.query<{ id: string; email: string; created_at: Date; expires_at: Date; accepted_at: Date | null; revoked_at: Date | null; accepted_nickname: string | null }>(
    `select i.id, i.email, i.created_at, i.expires_at, i.accepted_at, i.revoked_at, pc.nickname as accepted_nickname
     from public.creator_invitations i left join public.public_profile_cards pc on pc.id = i.accepted_by
     order by i.created_at desc limit 200`,
  );
}

export async function revokeInvitation(actorId: string, id: string, ipHash?: string): Promise<void> {
  const db = await getDb();
  await db.tx(async (q) => {
    const rows = await q.query<{ id: string }>(
      "update public.creator_invitations set revoked_at = now() where id = $1 and accepted_at is null and revoked_at is null returning id",
      [id],
    );
    if (rows.length === 0) throw Errors.conflict("この招待は取り消せません（使用済み、または取り消し済みです）");
    await audit(q, { actorId, action: "creator.invite.revoke", targetType: "invitation", targetId: id, ipHash });
  });
}

export async function createInvitation(actorId: string, email: string, ipHash?: string): Promise<string> {
  const token = randomToken();
  const db = await getDb();
  const settings = await getSettings();
  await db.tx(async (q) => {
    await q.query(
      "insert into public.creator_invitations (email, token_hash, invited_by, expires_at) values (lower($1), $2, $3, now() + interval '14 days')",
      [email, sha256(token), actorId],
    );
    await audit(q, { actorId, action: "creator.invite", targetType: "email", targetId: email.replace(/(^.).*(@.*$)/, "$1***$2"), ipHash });
  });
  const link = `${getEnv().appUrl}/become-creator?invite=${encodeURIComponent(token)}`;
  await sendEmail({
    to: email,
    subject: `【${settings.serviceName}】出品者登録のご招待`,
    text: `${settings.serviceName} の出品者としてご招待します。\n\n以下のリンクから14日以内に登録してください。\n${link}\n\n心当たりのない場合はこのメールを破棄してください。`,
  });
  return link;
}

// ---------------------------------------------------------------------------
// Stripe Connect onboarding (identity verification is performed by Stripe)
// ---------------------------------------------------------------------------
export async function startOnboarding(user: SessionUser & { creatorId: string }): Promise<string> {
  const provider = await getPaymentProvider();
  const db = await getDb();
  let account = await maybeOne<{ provider_account_id: string; mode: string }>(
    db,
    "select provider_account_id, mode from public.connected_accounts where creator_id = $1",
    [user.creatorId],
  );
  if (account && account.mode !== provider.mode) {
    throw Errors.conflict("決済モードが切り替わったため、運営者による受取アカウントの再設定が必要です");
  }
  if (!account) {
    const created = await provider.createConnectedAccount({ email: user.email, creatorId: user.creatorId, idempotencyKey: `connect:${user.creatorId}` });
    await db.query(
      `insert into public.connected_accounts (creator_id, provider, mode, provider_account_id)
       values ($1, $2, $3, $4) on conflict (creator_id) do nothing`,
      [user.creatorId, provider.kind, provider.mode, created.accountId],
    );
    account = { provider_account_id: created.accountId, mode: provider.mode };
  }
  const base = getEnv().appUrl;
  const link = await provider.createOnboardingLink(account.provider_account_id, `${base}/creator/verification?return=1`, `${base}/creator/verification?refresh=1`);
  return link.url;
}

/** Pulls the payout account's state from the provider and re-evaluates the creator's verification. */
export async function syncConnectedAccount(providerAccountId: string): Promise<void> {
  const provider = await getPaymentProvider();
  const db = await getDb();
  const row = await maybeOne<{ creator_id: string }>(db, "select creator_id from public.connected_accounts where provider_account_id = $1", [providerAccountId]);
  if (!row) return;
  const state = await provider.retrieveAccount(providerAccountId);
  const settings = await getSettings();
  const change = await db.tx(async (q) => {
    await q.query(
      `update public.connected_accounts set charges_enabled = $2, payouts_enabled = $3, details_submitted = $4,
              requirements_due = $5::jsonb, disabled_reason = $6
       where provider_account_id = $1`,
      [providerAccountId, state.chargesEnabled, state.payoutsEnabled, state.detailsSubmitted, JSON.stringify(state.requirementsDue), state.disabledReason],
    );
    return refreshCreatorVerification(q, row.creator_id, settings);
  });
  if (change.method !== "document" && change.before !== change.after && ["verified", "rejected", "requires_action"].includes(change.after)) {
    await notify({
      userId: change.userId,
      type: "verification_result",
      title: change.after === "verified" ? "本人確認が完了しました" : change.after === "rejected" ? "本人確認が承認されませんでした" : "本人確認に追加情報が必要です",
      body: change.after === "verified" ? "プロフィール審査の完了後、通話の受付を開始できます。" : "本人確認ページから手続きを再開してください。",
      link: "/creator/verification",
    });
  }
}

interface AccountState {
  charges_enabled: boolean | null;
  payouts_enabled: boolean | null;
  details_submitted: boolean | null;
  requirements_due: string[] | null;
  disabled_reason: string | null;
}

/** Identity result implied by the payment provider's own check of the payout account. */
export function stripeIdentity(a: AccountState | null): VerificationStatus {
  if (!a || a.details_submitted === null) return "unverified";
  if (a.charges_enabled && a.payouts_enabled && a.details_submitted) return "verified";
  if (a.disabled_reason?.startsWith("rejected")) return "rejected";
  if (!a.details_submitted) return "unverified";
  return Array.isArray(a.requirements_due) && a.requirements_due.length > 0 ? "requires_action" : "pending";
}

/**
 * Recomputes a creator's verification from its sources (reviewed ID document, payout account, age).
 * The only place that writes verifications.status, so the result never depends on event order.
 * Settings are passed in: loading them here would need a second connection inside the transaction.
 */
export async function refreshCreatorVerification(
  q: Queryable,
  creatorId: string,
  settings: Pick<PlatformSettings, "identityMethod">,
): Promise<{ before: VerificationStatus; after: VerificationStatus; userId: string; method: string }> {
  const row = await one<
    AccountState & { user_id: string; dob: string | null; identity_verified_at: Date | null; doc_status: string | null; before: VerificationStatus | null }
  >(
    q,
    `select c.user_id, p.date_of_birth as dob, p.identity_verified_at, v.status as before,
            (select i.status from public.identity_verifications i where i.user_id = c.user_id and i.status <> 'withdrawn' order by i.created_at desc limit 1) as doc_status,
            ca.charges_enabled, ca.payouts_enabled, ca.details_submitted, ca.requirements_due, ca.disabled_reason
     from public.creator_profiles c
     join public.profiles p on p.id = c.user_id
     left join public.verifications v on v.creator_id = c.id
     left join public.connected_accounts ca on ca.creator_id = c.id
     where c.id = $1`,
    [creatorId],
  );
  // A refused document can be submitted again, so it is "action required", not a final rejection.
  const document: VerificationStatus = row.identity_verified_at
    ? "verified"
    : row.doc_status === "submitted"
      ? "pending"
      : row.doc_status === "rejected"
        ? "requires_action"
        : "unverified";
  const identity = combineIdentity(settings.identityMethod, document, stripeIdentity(row));
  const adult = isAdult(row.dob, jstDateString(new Date()));
  const after: VerificationStatus = identity === "verified" ? (adult ? "verified" : "requires_action") : identity;
  await q.query(
    `update public.verifications set identity_status = $2, age_verified = $3, status = $4,
            verified_at = case when $4 = 'verified' then coalesce(verified_at, now()) else null end
     where creator_id = $1`,
    [creatorId, identity, identity === "verified" && adult, after],
  );
  if (after !== "verified") {
    await q.query("update public.creator_status set status = 'offline' where creator_id = $1 and status <> 'offline'", [creatorId]);
  }
  return { before: row.before ?? "unverified", after, userId: row.user_id, method: settings.identityMethod };
}

/** After the identity method was changed in the settings. */
export async function refreshAllVerifications(): Promise<number> {
  const db = await getDb();
  const settings = await getSettings();
  const rows = await db.query<{ id: string }>("select id from public.creator_profiles");
  for (const r of rows) await db.tx((q) => refreshCreatorVerification(q, r.id, settings));
  return rows.length;
}

/** DEMO only: completes the simulated onboarding (no real identity check takes place). */
export async function demoCompleteOnboarding(creatorId: string): Promise<void> {
  if (!getEnv().demoMode) throw Errors.forbidden();
  const db = await getDb();
  const ca = await maybeOne<{ provider_account_id: string }>(db, "select provider_account_id from public.connected_accounts where creator_id = $1", [creatorId]);
  if (!ca) throw Errors.conflict("先に本人確認の手続きを開始してください");
  await syncConnectedAccount(ca.provider_account_id);
}

export async function getVerificationState(creatorId: string) {
  const db = await getDb();
  return maybeOne<{
    status: VerificationStatus;
    identity_status: VerificationStatus;
    age_verified: boolean;
    profile_review_status: string;
    rejection_reason: string | null;
    verified_at: Date | null;
    provider: string;
    account_id: string | null;
    charges_enabled: boolean | null;
    payouts_enabled: boolean | null;
    details_submitted: boolean | null;
    requirements_due: string[] | null;
    disabled_reason: string | null;
    account_mode: string | null;
    creator_status: string;
    review_note: string | null;
  }>(
    db,
    `select v.status, v.identity_status, v.age_verified, v.profile_review_status, v.rejection_reason, v.verified_at, v.provider,
            ca.provider_account_id as account_id, ca.charges_enabled, ca.payouts_enabled, ca.details_submitted, ca.requirements_due,
            ca.disabled_reason, ca.mode as account_mode, c.status as creator_status, c.review_note
     from public.creator_profiles c
     left join public.verifications v on v.creator_id = c.id
     left join public.connected_accounts ca on ca.creator_id = c.id
     where c.id = $1`,
    [creatorId],
  );
}

// ---------------------------------------------------------------------------
// Admin profile review
// ---------------------------------------------------------------------------
async function reviewTx(q: Queryable, creatorId: string, decision: "approved" | "rejected", actorId: string, note: string | null, ipHash?: string) {
  const c = await one<{ status: string; user_id: string }>(q, "select status, user_id from public.creator_profiles where id = $1 for update", [creatorId]);
  if (decision === "approved") {
    await q.query(
      "update public.creator_profiles set status = 'approved', reviewed_by = $2, reviewed_at = now(), approved_at = coalesce(approved_at, now()), review_note = $3 where id = $1",
      [creatorId, actorId, note],
    );
  } else {
    await q.query(
      "update public.creator_profiles set status = 'rejected', reviewed_by = $2, reviewed_at = now(), review_note = $3 where id = $1",
      [creatorId, actorId, note],
    );
    await q.query("update public.creator_status set status = 'offline' where creator_id = $1", [creatorId]);
  }
  await q.query("update public.verifications set profile_review_status = $2, reviewed_by = $3 where creator_id = $1", [creatorId, decision, actorId]);
  await audit(q, { actorId, action: `creator.review.${decision}`, targetType: "creator", targetId: creatorId, details: { from: c.status, note }, ipHash });
  return c.user_id;
}

export async function reviewCreatorProfile(actorId: string, creatorId: string, decision: "approved" | "rejected", note: string | null, ipHash?: string): Promise<void> {
  if (decision === "rejected" && !note?.trim()) throw Errors.invalid("否認理由を入力してください");
  const db = await getDb();
  const userId = await db.tx((q) => reviewTx(q, creatorId, decision, actorId, note, ipHash));
  await notify({
    userId,
    type: "verification_result",
    title: decision === "approved" ? "プロフィール審査が承認されました" : "プロフィール審査が承認されませんでした",
    body: decision === "approved" ? "本人確認が完了していれば、ダッシュボードから受付を開始できます。" : `理由: ${note ?? ""}`,
    link: "/creator/verification",
  });
}
