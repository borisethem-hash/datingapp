import { apiRoute } from "@/server/http/route";
import { listOnlineCreators } from "@/server/services/creators";

/** Public list of creators available right now (home page "今すぐ話せる人"). */
export const GET = apiRoute(
  { auth: "optional", rateLimit: { name: "online-list", limit: 60, windowSeconds: 60 } },
  async ({ user }) => ({ items: await listOnlineCreators(12, user?.id ?? null) }),
);
