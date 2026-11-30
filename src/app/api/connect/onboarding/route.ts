import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { startOnboarding } from "@/server/services/verification";

/** Starts / resumes Stripe Connect onboarding (identity verification + payout account). */
export const POST = apiRoute(
  { auth: "creator:manage_own", rateLimit: { name: "connect-onboarding", limit: 10, windowSeconds: 60 } },
  async ({ user }) => {
    if (!user!.creatorId) throw Errors.forbidden();
    return { url: await startOnboarding({ ...user!, creatorId: user!.creatorId }) };
  },
);
