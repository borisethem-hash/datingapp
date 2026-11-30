import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { getPresence, heartbeat, setPresence } from "@/server/services/presence";

/** Public: current availability of one creator (used by the profile page CTA). */
export const GET = apiRoute(
  { auth: "none", body: z.object({ creatorId: z.uuid() }), rateLimit: { name: "presence-read", limit: 120, windowSeconds: 60 } },
  async ({ body }) => ({ presence: await getPresence(body.creatorId) }),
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
