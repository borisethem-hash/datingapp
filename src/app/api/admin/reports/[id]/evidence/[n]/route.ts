import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { MAX_REPORT_EVIDENCE, readReportEvidence } from "@/server/services/reports";

/** Streams one report screenshot to staff (MFA required). Every view is audited; nothing is cached. */
export const GET = apiRoute(
  { auth: "moderation:reports", rateLimit: { name: "report-evidence-view", limit: 120, windowSeconds: 60 }, allowDuringMaintenance: true },
  async ({ user, params, ipHash }) => {
    const id = params.id ?? "";
    const n = Number(params.n);
    if (!/^[0-9a-f-]{36}$/.test(id) || !Number.isInteger(n) || n < 1 || n > MAX_REPORT_EVIDENCE) throw Errors.notFound();
    const image = await readReportEvidence(user!.id, id, n - 1, ipHash);
    return new Response(Buffer.from(image.data), {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  },
);
