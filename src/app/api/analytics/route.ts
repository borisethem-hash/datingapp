import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { recordAnalytics } from "@/server/services/analytics";

const schema = z.object({
  event: z.enum(["profile_view", "share_click"]),
  creatorId: z.uuid(),
  visitorId: z.string().regex(/^[a-zA-Z0-9-]{8,64}$/).nullish(),
  utmSource: z.string().max(100).nullish(),
  utmMedium: z.string().max(100).nullish(),
  utmCampaign: z.string().max(100).nullish(),
  referrerHost: z.string().max(200).nullish(),
  path: z.string().max(300).nullish(),
});

/** First-party, cookie-less page analytics for creator landing pages (UTM / referrer / conversion). */
export const POST = apiRoute(
  { auth: "optional", body: schema, rateLimit: { name: "analytics", limit: 60, windowSeconds: 60 } },
  async ({ user, body }) => {
    await recordAnalytics({
      eventType: body.event,
      creatorId: body.creatorId,
      userId: user?.id ?? null,
      visitorId: body.visitorId,
      utmSource: body.utmSource,
      utmMedium: body.utmMedium,
      utmCampaign: body.utmCampaign,
      referrerHost: body.referrerHost,
      path: body.path,
    });
    return { ok: true };
  },
);
