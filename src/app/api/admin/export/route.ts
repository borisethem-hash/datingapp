import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb } from "@/server/db";
import { exportDataset } from "@/server/services/admin";
import { audit } from "@/server/services/audit";

export const GET = apiRoute(
  {
    auth: "admin:export",
    body: z.object({ kind: z.enum(["users", "transactions", "earnings", "payouts"]) }),
    rateLimit: { name: "admin-export", limit: 10, windowSeconds: 60 },
    allowDuringMaintenance: true,
  },
  async ({ user, body, ipHash }) => {
    const { filename, csv } = await exportDataset(body.kind);
    const db = await getDb();
    await audit(db, { actorId: user!.id, action: "export.csv", targetType: "dataset", targetId: body.kind, ipHash });
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
