import { NextResponse } from "next/server";
import { apiRoute } from "@/server/http/route";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";
import { getVoiceProvider, sessionIdFromRoom } from "@/server/providers/voice";
import { recordVoiceEvent } from "@/server/services/calls";
import { markWebhook, recordWebhookEvent } from "@/server/services/payments";

/**
 * LiveKit webhooks: participant joined / left, track published / unpublished, room finished.
 * The signed JWT in the Authorization header (incl. body hash) is verified by the SDK.
 * Each event becomes a call_event; billable intervals are rebuilt from the full event log,
 * which makes delayed / duplicated / out-of-order deliveries harmless.
 */
export const POST = apiRoute({ auth: "none", csrf: false, allowDuringMaintenance: true }, async ({ req }) => {
  if (getEnv().demoMode) throw Errors.notFound();
  const raw = await req.text();
  const voice = await getVoiceProvider();
  let event;
  try {
    event = await voice.receiveWebhook(raw, req.headers.get("authorization"));
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  const sessionId = sessionIdFromRoom(event.roomName);
  if (!sessionId || event.type === "ignored" || event.type === "room_started") return { received: true };
  const state = await recordWebhookEvent("livekit", event.eventId, event.raw.event as string, event.raw);
  if (state === "duplicate") return { received: true, duplicate: true };
  try {
    await recordVoiceEvent({
      sessionId,
      type: event.type,
      identity: event.identity,
      connectionId: event.connectionId,
      occurredAt: event.occurredAt,
      source: "livekit_webhook",
      externalId: `lk:${event.eventId}`,
      payload: event.raw,
    });
    await markWebhook("livekit", event.eventId, "processed");
    return { received: true };
  } catch (e) {
    await markWebhook("livekit", event.eventId, "failed", e instanceof Error ? e.message : "failed");
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
});
