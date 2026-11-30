import { apiRoute } from "@/server/http/route";
import { getDb, maybeOne } from "@/server/db";
import { Errors } from "@/server/errors";
import { getVerificationState, syncConnectedAccount } from "@/server/services/verification";

export const GET = apiRoute(
  { auth: "creator:manage_own", rateLimit: { name: "connect-status", limit: 30, windowSeconds: 60 } },
  async ({ user }) => {
    const creatorId = user!.creatorId;
    if (!creatorId) throw Errors.forbidden();
    const db = await getDb();
    const ca = await maybeOne<{ provider_account_id: string }>(db, "select provider_account_id from public.connected_accounts where creator_id = $1", [creatorId]);
    if (ca) await syncConnectedAccount(ca.provider_account_id);
    return getVerificationState(creatorId);
  },
);
