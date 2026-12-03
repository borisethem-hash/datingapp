import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { readImageUpload } from "@/server/providers/storage";
import { addReportEvidence } from "@/server/services/reports";

/** Adds one screenshot (multipart/form-data, field "file") to the caller's own, just-sent report. */
export const POST = apiRoute(
  { auth: "report:create", rateLimit: { name: "report-evidence", limit: 20, windowSeconds: 600 } },
  async ({ req, user, params }) => {
    const id = params.id ?? "";
    if (!/^[0-9a-f-]{36}$/.test(id)) throw Errors.notFound("通報が見つかりません");
    const { file } = await readImageUpload(req);
    return { count: await addReportEvidence(user!, id, file) };
  },
);
