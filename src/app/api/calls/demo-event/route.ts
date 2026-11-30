import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb, maybeOne } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";
import { recordVoiceEvent } from "@/server/services/calls";
import { clearDemoHeartbeat, touchDemoHeartbeat } from "@/server/services/demo-voice";
import { verifyDemoVoiceToken } from "@/server/providers/voice/demo";

/**
 * DEMO ONLY: the simulated call screen reports joins / leaves / heartbeats here, standing in for
 * LiveKit webhooks. The identity comes from the signed demo token, never from the request body.
 */
const schema = z.object({
  sessionId: z.uuid(),
  token: z.string().min(10).max(500),
  connectionId: z.string().regex(/^[a-z0-9-]{6,40}$/),
  type: z.enum(["joined", "left", "heartbeat"]),
});

export const POST = apiRoute(
  { auth: "user", body: schema, rateLimit: { name: "demo-event", limit: 120, windowSeconds: 60 }, allowDuringMaintenance: true },
  async ({ user, body }) => {
    if (!getEnv().demoMode) throw Errors.forbidden();
    const claims = verifyDemoVoiceToken(body.token);
    if (!claims || claims.roomName !== `tr_${body.sessionId}` || !claims.identity.endsWith(`:${user!.id}`)) {
      throw Errors.forbidden("参加トークンが無効です");
    }
    const db = await getDb();
    const s = await maybeOne<{ id: string }>(db, "select id from public.call_sessions where id = $1", [body.sessionId]);
    if (!s) throw Errors.notFound();
    if (body.type === "heartbeat") {
      touchDemoHeartbeat(body.sessionId, body.connectionId);
      return { ok: true };
    }
    if (body.type === "joined") touchDemoHeartbeat(body.sessionId, body.connectionId);
    else clearDemoHeartbeat(body.sessionId, body.connectionId);
    const result = await recordVoiceEvent({
      sessionId: body.sessionId,
      type: body.type === "joined" ? "audio_on" : "left",
      identity: claims.identity,
      connectionId: body.connectionId,
      occurredAt: new Date(),
      source: "demo",
      externalId: `demo:${body.connectionId}:${body.type}`,
    });
    return { ok: true, status: result.status };
  },
);
