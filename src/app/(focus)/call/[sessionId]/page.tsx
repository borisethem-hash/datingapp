import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CallScreen } from "@/components/call/call-screen";
import { requirePageUser } from "@/server/auth/session";
import { getCallView } from "@/server/services/calls";
import { isAppError } from "@/server/errors";

export const metadata: Metadata = { title: "通話", robots: { index: false } };

export default async function CallPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) notFound();
  const user = await requirePageUser(`/call/${sessionId}`);
  let view;
  try {
    view = await getCallView(user, sessionId);
  } catch (e) {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  }
  if (!["accepted", "connecting", "active", "reconnecting"].includes(view.status)) {
    if (view.status === "requested" || view.status === "ringing") redirect(`/checkout/${view.creator.id}?session=${view.id}`);
    redirect(`/call/${sessionId}/summary`);
  }
  return <CallScreen initial={view} />;
}
