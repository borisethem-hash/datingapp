import "server-only";
import { getDb, maybeOne } from "@/server/db";
import { Errors } from "@/server/errors";
import { missingCallService, payoutAccountReady } from "./readiness";

/** A creator whose browser has not sent a heartbeat for this long is shown as offline. */
export const HEARTBEAT_STALE_SECONDS = 75;
export const HEARTBEAT_INTERVAL_SECONDS = 25;

export type Presence = "online" | "offline" | "busy" | "away";

/**
 * SQL expression for the effective presence of creator alias `c` with status row alias `cs`.
 * "busy" is derived from live call sessions so it can never get stuck.
 *
 * `viewer` (SQL expression of a customer id): that customer's own unpaid request does not count as busy.
 * It is replaced by their next request, so leaving the payment screen never locks them out.
 */
export function presenceSql(c = "c", cs = "cs", viewer?: string): string {
  // coalesce: for guests the viewer is NULL, and "not NULL" would silently drop the row.
  const own = viewer ? ` and not coalesce(ls.status = 'requested' and ls.customer_id = ${viewer}::uuid, false)` : "";
  return `(case
    when exists (select 1 from public.call_sessions ls where ls.creator_id = ${c}.id
                 and ls.status in ('requested','ringing','accepted','connecting','active','reconnecting','ending')${own}) then 'busy'
    when ${cs}.status in ('online','away','busy') and ${cs}.last_heartbeat_at > now() - interval '${HEARTBEAT_STALE_SECONDS} seconds'
      then ${cs}.status
    else 'offline' end)`;
}

export async function getPresence(creatorId: string, viewerId?: string): Promise<Presence> {
  const db = await getDb();
  const row = await maybeOne<{ presence: Presence }>(
    db,
    `select ${presenceSql("c", "cs", "$2")} as presence
     from public.creator_profiles c left join public.creator_status cs on cs.creator_id = c.id
     where c.id = $1`,
    [creatorId, viewerId ?? null],
  );
  return row?.presence ?? "offline";
}

/** Presence of several creators at once (live badges on lists). Unknown ids are simply absent. */
export async function getPresenceMany(creatorIds: string[]): Promise<Record<string, Presence>> {
  if (creatorIds.length === 0) return {};
  const db = await getDb();
  const rows = await db.query<{ id: string; presence: Presence }>(
    `select c.id, ${presenceSql()} as presence
     from public.creator_profiles c left join public.creator_status cs on cs.creator_id = c.id
     where c.id in (select (jsonb_array_elements_text($1::jsonb))::uuid)`,
    [JSON.stringify(creatorIds)],
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.presence]));
}

/** Changes the creator's own availability. Only publicly approved + verified creators may go online. */
export async function setPresence(creatorId: string, status: "online" | "offline" | "away"): Promise<Presence> {
  const db = await getDb();
  if (status !== "offline") {
    const ok = await maybeOne<{ ok: boolean }>(
      db,
      `select (c.status = 'approved' and v.status = 'verified' and p.status = 'active') as ok
       from public.creator_profiles c
       join public.profiles p on p.id = c.user_id
       left join public.verifications v on v.creator_id = c.id
       where c.id = $1`,
      [creatorId],
    );
    if (!ok?.ok) {
      throw Errors.forbidden("本人確認とプロフィール審査が完了するまで受付を開始できません");
    }
    const missing = missingCallService();
    if (missing) throw Errors.notConfigured(missing);
    if (!(await payoutAccountReady(db, creatorId))) {
      throw Errors.forbidden("報酬の受取口座の登録が完了するまで受付を開始できません");
    }
  }
  await db.query(
    `insert into public.creator_status (creator_id, status, last_heartbeat_at) values ($1, $2, now())
     on conflict (creator_id) do update set status = excluded.status, last_heartbeat_at = now()`,
    [creatorId, status],
  );
  await db.query("update public.creator_profiles set last_active_at = now() where id = $1", [creatorId]);
  return getPresence(creatorId);
}

export async function heartbeat(creatorId: string): Promise<Presence> {
  const db = await getDb();
  await db.query(
    `update public.creator_status set last_heartbeat_at = now()
     where creator_id = $1 and status in ('online', 'away', 'busy')`,
    [creatorId],
  );
  await db.query("update public.creator_profiles set last_active_at = now() where id = $1", [creatorId]);
  return getPresence(creatorId);
}

/** Cron: flip stale online/away rows to offline so Realtime subscribers see the change. */
export async function expireStalePresence(): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ creator_id: string }>(
    `update public.creator_status set status = 'offline'
     where status in ('online', 'away', 'busy')
       and (last_heartbeat_at is null or last_heartbeat_at < now() - interval '${HEARTBEAT_STALE_SECONDS} seconds')
     returning creator_id`,
  );
  return rows.length;
}
