import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { endCall } from "@/server/services/calls";

/** Ends the call. The end time and charge are always determined on the server. */
export const POST = apiRoute(
  {
    auth: "user",
    body: z.object({ sessionId: z.uuid(), emergency: z.boolean().optional() }),
    rateLimit: { name: "call-end", limit: 30, windowSeconds: 60 },
    allowDuringMaintenance: true,
  },
  async ({ user, body }) => {
    await endCall(user!, body.sessionId, { emergency: body.emergency });
    return { ok: true };
  },
);
