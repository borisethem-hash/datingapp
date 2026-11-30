import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { createReport, REPORT_CATEGORIES, type ReportCategory } from "@/server/services/reports";

const categories = Object.keys(REPORT_CATEGORIES) as [ReportCategory, ...ReportCategory[]];

export const POST = apiRoute(
  {
    auth: "report:create",
    body: z.object({
      targetUserId: z.uuid().nullish(),
      creatorId: z.uuid().nullish(),
      callSessionId: z.uuid().nullish(),
      reviewId: z.uuid().nullish(),
      category: z.enum(categories),
      detail: z.string().max(2000).nullish(),
    }),
    rateLimit: { name: "report", limit: 10, windowSeconds: 600 },
  },
  async ({ user, body }) => ({ id: await createReport(user!, body) }),
);
