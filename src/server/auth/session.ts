import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getDb, maybeOne } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";
import { hasPermission, isStaff, type AccountStatus, type Permission, type Role } from "@/domain/permissions";
import { demoCurrentUserId } from "./demo";

export interface SessionUser {
  id: string;
  email: string | null;
  nickname: string;
  avatarUrl: string | null;
  roles: Role[];
  status: AccountStatus;
  suspendedUntil: Date | null;
  isDemo: boolean;
  termsAccepted: boolean;
  ageConfirmed: boolean;
  identityVerified: boolean;
  creatorId: string | null;
  creatorSlug: string | null;
  creatorStatus: string | null;
  /** Authenticator assurance level (Supabase MFA). null in demo mode. */
  aal: "aal1" | "aal2" | null;
  mfaEnrolled: boolean;
}

interface ProfileRow {
  id: string;
  email: string | null;
  nickname: string;
  avatar_url: string | null;
  status: AccountStatus;
  suspended_until: Date | null;
  is_demo: boolean;
  terms_accepted_at: Date | null;
  age_confirmed_at: Date | null;
  identity_verified_at: Date | null;
  roles: Role[] | null;
  creator_id: string | null;
  creator_slug: string | null;
  creator_status: string | null;
}

export async function loadSessionUser(userId: string): Promise<Omit<SessionUser, "aal" | "mfaEnrolled"> | null> {
  const db = await getDb();
  const row = await maybeOne<ProfileRow>(
    db,
    `select p.id, u.email, p.nickname, p.avatar_url, p.status, p.suspended_until, p.is_demo,
            p.terms_accepted_at, p.age_confirmed_at, p.identity_verified_at,
            (select coalesce(json_agg(r.role), '[]'::json) from public.user_roles r where r.user_id = p.id) as roles,
            c.id as creator_id, c.slug as creator_slug, c.status as creator_status
     from public.profiles p
     join auth.users u on u.id = p.id
     left join public.creator_profiles c on c.user_id = p.id
     where p.id = $1`,
    [userId],
  );
  if (!row || row.status === "deleted") return null;
  let status = row.status;
  if (status === "suspended" && row.suspended_until && row.suspended_until.getTime() < Date.now()) {
    // Temporary suspension has expired.
    await db.query(
      "update public.profiles set status = 'active', suspended_until = null where id = $1 and status = 'suspended'",
      [row.id],
    );
    status = "active";
  }
  return {
    id: row.id,
    email: row.email,
    nickname: row.nickname,
    avatarUrl: row.avatar_url,
    roles: row.roles ?? ["customer"],
    status,
    suspendedUntil: row.suspended_until,
    isDemo: row.is_demo,
    termsAccepted: row.terms_accepted_at !== null,
    ageConfirmed: row.age_confirmed_at !== null,
    identityVerified: row.identity_verified_at !== null,
    creatorId: row.creator_id,
    creatorSlug: row.creator_slug,
    creatorStatus: row.creator_status,
  };
}

/** Current user for this request (memoised per request). Returns null for guests. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const env = getEnv();
  if (env.demoMode) {
    const id = await demoCurrentUserId();
    if (!id) return null;
    const user = await loadSessionUser(id);
    return user ? { ...user, aal: null, mfaEnrolled: false } : null;
  }
  const { supabaseServer } = await import("./supabase");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const user = await loadSessionUser(data.user.id);
  if (!user) return null;
  let aal: SessionUser["aal"] = "aal1";
  let mfaEnrolled = false;
  if (isStaff(user.roles)) {
    const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    aal = (level.data?.currentLevel as SessionUser["aal"]) ?? "aal1";
    mfaEnrolled = level.data?.nextLevel === "aal2";
  }
  return { ...user, email: user.email ?? data.user.email ?? null, aal, mfaEnrolled };
});

// ---------------------------------------------------------------------------
// Guards for Server Components / Server Actions (redirect) and API routes (throw).
// ---------------------------------------------------------------------------

export async function requirePageUser(nextPath: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (!user.termsAccepted || !user.ageConfirmed) redirect(`/onboarding?next=${encodeURIComponent(nextPath)}`);
  return user;
}

export async function requirePageCreator(nextPath: string): Promise<SessionUser & { creatorId: string }> {
  const user = await requirePageUser(nextPath);
  if (!user.creatorId || !user.roles.includes("creator")) redirect("/become-creator");
  return user as SessionUser & { creatorId: string };
}

/** Staff pages: admin/moderator role + MFA (aal2) outside demo mode. */
export async function requirePageStaff(nextPath: string, opts: { adminOnly?: boolean } = {}): Promise<SessionUser> {
  const user = await requirePageUser(nextPath);
  const ok = opts.adminOnly ? user.roles.includes("admin") : isStaff(user.roles);
  if (!ok) redirect("/mypage?error=forbidden");
  if (!getEnv().demoMode && user.aal !== "aal2" && !nextPath.startsWith("/admin/mfa")) {
    redirect(`/admin/mfa?next=${encodeURIComponent(nextPath)}`);
  }
  return user;
}

export async function requireApiUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw Errors.unauthorized();
  if (user.status === "banned") throw Errors.suspended();
  if (!user.termsAccepted || !user.ageConfirmed) throw Errors.forbidden("利用規約への同意と年齢確認が必要です");
  return user;
}

export async function requireApiPermission(permission: Permission): Promise<SessionUser> {
  const user = await requireApiUser();
  if (!hasPermission(user.roles, permission, user.status)) {
    if (user.status === "suspended") throw Errors.suspended();
    throw Errors.forbidden();
  }
  if (permission.startsWith("admin:") || permission.startsWith("moderation:")) {
    if (!getEnv().demoMode && user.aal !== "aal2") throw Errors.forbidden("管理操作には多要素認証が必要です");
  }
  return user;
}

export function can(user: SessionUser | null, permission: Permission): boolean {
  return !!user && hasPermission(user.roles, permission, user.status);
}
