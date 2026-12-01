import "server-only";
import { getDb, maybeOne } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";
import { isStaff } from "@/domain/permissions";

export interface MemberProfile {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  bio: string | null;
  memberSince: Date;
  identityVerified: boolean;
  /** History between this member (as customer) and the viewing creator. */
  callCount: number;
  callSeconds: number;
  lastCallAt: Date | null;
  blockedByViewer: boolean;
  isSelf: boolean;
}

/**
 * Profile of a member, shown to the people they deal with: the creators they have called (or tried to
 * call with an authorised payment) or booked, the operators, and themselves. Everyone else gets null,
 * so member profiles cannot be enumerated. Private data (e-mail, birthday, legal name) is never included.
 */
export async function getMemberProfile(viewer: SessionUser, memberId: string): Promise<MemberProfile | null> {
  const db = await getDb();
  const row = await maybeOne<{
    id: string;
    nickname: string;
    avatar_url: string | null;
    bio: string | null;
    created_at: Date;
    verified: boolean;
    related: boolean;
    call_count: number;
    call_seconds: number;
    last_call_at: Date | null;
    blocked: boolean;
  }>(
    db,
    `select p.id, p.nickname, p.avatar_url, p.bio, p.created_at, p.identity_verified_at is not null as verified,
            (exists (select 1 from public.call_sessions s join public.payments pm on pm.call_session_id = s.id
                     where s.customer_id = p.id and s.creator_user_id = $2 and pm.authorized_at is not null)
             or exists (select 1 from public.reservations r where r.customer_id = p.id and r.creator_user_id = $2)) as related,
            (select count(*)::int from public.call_sessions s where s.customer_id = p.id and s.creator_user_id = $2 and s.status = 'completed' and s.final_amount > 0) as call_count,
            (select coalesce(sum(s.billable_seconds), 0)::float8 from public.call_sessions s where s.customer_id = p.id and s.creator_user_id = $2 and s.status = 'completed') as call_seconds,
            (select max(s.started_at) from public.call_sessions s where s.customer_id = p.id and s.creator_user_id = $2 and s.status = 'completed' and s.final_amount > 0) as last_call_at,
            exists (select 1 from public.blocks b where b.blocker_id = $2 and b.blocked_id = p.id) as blocked
     from public.profiles p where p.id = $1 and p.status <> 'deleted'`,
    [memberId, viewer.id],
  );
  if (!row) return null;
  const isSelf = row.id === viewer.id;
  if (!isSelf && !row.related && !isStaff(viewer.roles)) return null;
  return {
    id: row.id,
    nickname: row.nickname,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    memberSince: row.created_at,
    identityVerified: row.verified,
    callCount: row.call_count,
    callSeconds: Number(row.call_seconds),
    lastCallAt: row.last_call_at,
    blockedByViewer: row.blocked,
    isSelf,
  };
}
