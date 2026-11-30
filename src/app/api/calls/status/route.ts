import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getCallView } from "@/server/services/calls";

export const GET = apiRoute(
  {
    auth: "user",
    body: z.object({ sessionId: z.uuid() }),
    rateLimit: { name: "call-status", limit: 150, windowSeconds: 60 },
    allowDuringMaintenance: true,
  },
  async ({ user, body }) => getCallView(user!, body.sessionId),
);
