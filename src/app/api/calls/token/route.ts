import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { issueMediaToken } from "@/server/services/calls";

/** Short-lived (10 min) room token, only for the two participants of a live call. */
export const POST = apiRoute(
  { auth: "user", body: z.object({ sessionId: z.uuid() }), rateLimit: { name: "call-token", limit: 30, windowSeconds: 60 } },
  async ({ user, body }) => issueMediaToken(user!, body.sessionId),
);
