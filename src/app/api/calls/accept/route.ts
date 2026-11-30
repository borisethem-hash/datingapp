import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { acceptCall } from "@/server/services/calls";

export const POST = apiRoute(
  { auth: "creator:receive_calls", body: z.object({ sessionId: z.uuid() }), rateLimit: { name: "call-accept", limit: 30, windowSeconds: 60 } },
  async ({ user, body }) => acceptCall(user!, body.sessionId),
);
