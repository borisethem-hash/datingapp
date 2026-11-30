import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { simulateIncomingCall } from "@/server/demo/autopilot";

/** DEMO ONLY: places a simulated incoming call from the demo bot customer to the current creator. */
export const POST = apiRoute(
  { auth: "creator:receive_calls", rateLimit: { name: "demo-simulate", limit: 5, windowSeconds: 60 } },
  async ({ user }) => {
    if (!user!.creatorId) throw Errors.forbidden();
    const sessionId = await simulateIncomingCall({ ...user!, creatorId: user!.creatorId });
    return { sessionId };
  },
);
