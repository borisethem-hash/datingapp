import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { cancelCall } from "@/server/services/calls";

export const POST = apiRoute(
  { auth: "user", body: z.object({ sessionId: z.uuid() }), rateLimit: { name: "call-cancel", limit: 30, windowSeconds: 60 } },
  async ({ user, body }) => {
    await cancelCall(user!, body.sessionId);
    return { ok: true };
  },
);
