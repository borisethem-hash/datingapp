import "server-only";
import { getDb, maybeOne, type Queryable } from "@/server/db";
import { Errors } from "@/server/errors";

export async function isBlockedEitherWay(q: Queryable, a: string, b: string): Promise<boolean> {
  const row = await maybeOne(
    q,
    `select 1 from public.blocks
     where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1) limit 1`,
    [a, b],
  );
  return row !== null;
}

/**
 * Blocks another user. Pending call requests / reservations between the two are cancelled safely;
 * a call in progress is ended through the normal finalisation path (billing only connected time).
 */
export async function blockUser(blockerId: string, blockedId: string): Promise<{ endedSessionIds: string[] }> {
  if (blockerId === blockedId) throw Errors.invalid("自分自身はブロックできません");
  const db = await getDb();
  const target = await maybeOne(db, "select 1 from public.profiles where id = $1", [blockedId]);
  if (!target) throw Errors.notFound("ユーザーが見つかりません");
  const live = await db.tx(async (q) => {
    await q.query(
      "insert into public.blocks (blocker_id, blocked_id) values ($1, $2) on conflict do nothing",
      [blockerId, blockedId],
    );
    await q.query(
      `update public.reservations set status = case when customer_id = $1 then 'cancelled_by_customer' else 'cancelled_by_creator' end,
              cancel_reason = 'ブロックによる自動キャンセル', cancelled_by = $1, cancelled_at = now()
       where status in ('pending', 'confirmed')
         and ((customer_id = $1 and creator_user_id = $2) or (customer_id = $2 and creator_user_id = $1))`,
      [blockerId, blockedId],
    );
    const sessions = await q.query<{ id: string }>(
      `select id from public.call_sessions
       where status in ('requested','ringing','accepted','connecting','active','reconnecting')
         and ((customer_id = $1 and creator_user_id = $2) or (customer_id = $2 and creator_user_id = $1))`,
      [blockerId, blockedId],
    );
    return sessions.map((s) => s.id);
  });
  if (live.length > 0) {
    const { terminateSession } = await import("./calls");
    for (const id of live) await terminateSession(id, { reason: "blocked", actorId: blockerId });
  }
  return { endedSessionIds: live };
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  const db = await getDb();
  await db.query("delete from public.blocks where blocker_id = $1 and blocked_id = $2", [blockerId, blockedId]);
}

export async function listBlocks(userId: string) {
  const db = await getDb();
  return db.query<{ blocked_id: string; nickname: string; avatar_url: string | null; created_at: Date }>(
    `select b.blocked_id, c.nickname, c.avatar_url, b.created_at
     from public.blocks b join public.public_profile_cards c on c.id = b.blocked_id
     where b.blocker_id = $1 order by b.created_at desc`,
    [userId],
  );
}
