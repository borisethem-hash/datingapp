import "server-only";
import { getDb, maybeOne } from "@/server/db";
import { Errors } from "@/server/errors";

/** A creator whose browser has not sent a heartbeat for this long is shown as offline. */
export const HEARTBEAT_STALE_SECONDS = 75;
export const HEARTBEAT_INTERVAL_SECONDS = 25;

export type Presence = "online" | "offline" | "busy" | "away";

/**
 * SQL expression for the effective presence of creator alias `c` with status row alias `cs`.
 * "busy" is derived from live call sessions so it can never get stuck.
 */
export function presenceSql(c = "c", cs = "cs"): string {
  return `(case
    when exists (select 1 from public.call_sessions ls where ls.creator_id = ${c}.id
                 and ls.status in ('requested','ringing','accepted','connecting','active','reconnecting','ending')) then 'busy'
    when ${cs}.status in ('online','away','busy') and ${cs}.last_heartbeat_at > now() - interval '${HEARTBEAT_STALE_SECONDS} seconds'
      then ${cs}.status
    else 'offline' end)`;
}

export async function getPresence(creatorId: string): Promise<Presence> {
  const db = await getDb();
  const row = await maybeOne<{ presence: Presence }>(
    db,
    `select ${presenceSql()} as presence
     from public.creator_profiles c left join public.creator_status cs on cs.creator_id = c.id
     where c.id = $1`,
    [creatorId],
  );
  return row?.presence ?? "offline";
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
