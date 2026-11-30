import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb, maybeOne } from "@/server/db";
import { Errors } from "@/server/errors";
import { blockUser, unblockUser } from "@/server/services/blocks";

const schema = z
  .object({ userId: z.uuid().nullish(), creatorId: z.uuid().nullish(), callSessionId: z.uuid().nullish(), action: z.enum(["block", "unblock"]) })
  .refine((v) => v.userId || v.creatorId || v.callSessionId, { message: "対象を指定してください" });

export const POST = apiRoute(
  { auth: "block:manage", body: schema, rateLimit: { name: "block", limit: 20, windowSeconds: 60 } },
  async ({ user, body }) => {
    const db = await getDb();
    let target = body.userId ?? null;
    if (!target && body.creatorId) {
      target = (await maybeOne<{ user_id: string }>(db, "select user_id from public.creator_profiles where id = $1", [body.creatorId]))?.user_id ?? null;
    }
    if (!target && body.callSessionId) {
      const s = await maybeOne<{ customer_id: string; creator_user_id: string }>(
        db,
        "select customer_id, creator_user_id from public.call_sessions where id = $1",
        [body.callSessionId],
      );
      if (s && (s.customer_id === user!.id || s.creator_user_id === user!.id)) {
        target = s.customer_id === user!.id ? s.creator_user_id : s.customer_id;
      }
    }
    if (!target) throw Errors.notFound("対象ユーザーが見つかりません");
    if (body.action === "unblock") {
      await unblockUser(user!.id, target);
      return { ok: true };
    }
    return blockUser(user!.id, target);
  },
);
