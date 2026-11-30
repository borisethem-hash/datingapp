import { apiRoute } from "@/server/http/route";
import { getIncomingCalls } from "@/server/services/calls";
import { getPresence } from "@/server/services/presence";
import { Errors } from "@/server/errors";

export const GET = apiRoute(
  { auth: "creator:receive_calls", rateLimit: { name: "call-incoming", limit: 120, windowSeconds: 60 }, allowDuringMaintenance: true },
  async ({ user }) => {
    if (!user!.creatorId) throw Errors.forbidden();
    const [presence, calls] = await Promise.all([getPresence(user!.creatorId), getIncomingCalls(user!.creatorId)]);
    return { presence, calls, userId: user!.id };
  },
);
