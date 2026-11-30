import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { rejectCall } from "@/server/services/calls";

export const POST = apiRoute(
  { auth: "creator:receive_calls", body: z.object({ sessionId: z.uuid() }), rateLimit: { name: "call-reject", limit: 30, windowSeconds: 60 } },
  async ({ user, body }) => {
    await rejectCall(user!, body.sessionId);
    return { ok: true };
  },
);
