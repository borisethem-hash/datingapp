import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { getPresence, getPresenceMany, heartbeat, setPresence } from "@/server/services/presence";

const readSchema = z
  .object({
    creatorId: z.uuid().optional(),
    /** Comma-separated ids: every card on a list page is refreshed with one request. */
    ids: z
      .string()
      .max(60 * 37)
      .transform((v) => v.split(",").filter(Boolean))
      .pipe(z.array(z.uuid()).max(60))
      .optional(),
  })
  .refine((v) => v.creatorId || v.ids, { message: "対象を指定してください" });

/** Public: current availability of one creator (profile page) or of several (cards on list pages). */
export const GET = apiRoute(
  { auth: "none", body: readSchema, rateLimit: { name: "presence-read", limit: 120, windowSeconds: 60 } },
  async ({ body }) => (body.creatorId ? { presence: await getPresence(body.creatorId) } : { presences: await getPresenceMany(body.ids ?? []) }),
);

const schema = z.object({ action: z.enum(["online", "offline", "away", "heartbeat"]) });

export const POST = apiRoute(
  { auth: "creator:receive_calls", body: schema, rateLimit: { name: "presence", limit: 60, windowSeconds: 60 }, allowDuringMaintenance: true },
  async ({ user, body }) => {
    const creatorId = user!.creatorId;
    if (!creatorId) throw Errors.forbidden();
    const presence = body.action === "heartbeat" ? await heartbeat(creatorId) : await setPresence(creatorId, body.action);
    return { presence };
  },
);
