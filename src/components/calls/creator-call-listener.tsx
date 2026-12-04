"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Phone, PhoneOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/common/user-avatar";
import { api, errorMessage } from "@/lib/api-client";
import { perMinute } from "@/lib/format";
import { startRinging, stopRinging, unlockAudio } from "@/lib/ringtone";
import { setPresenceValue, usePresenceValue, type PresenceValue } from "@/lib/presence-store";
import { useRealtime } from "@/lib/supabase-browser";

interface Incoming {
  id: string;
  status: string;
  maxMinutes: number;
  pricePerMinute: number;
  ringExpiresAt: string | null;
  nickname: string;
  avatarUrl: string | null;
  isReservation: boolean;
  previousCalls: number;
  verified: boolean;
}

const HEARTBEAT_MS = 25_000;

/**
 * Mounted on every page for approved creators: keeps the presence heartbeat alive and shows the
 * incoming-call screen. Browsers throttle background tabs and phones may suspend them entirely, so
 * this can never guarantee 24/7 reachability; Web Push is used as a best-effort supplement.
 */
export function CreatorCallListener() {
  const router = useRouter();
  const pathname = usePathname();
  const presence = usePresenceValue();
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [userId, setUserId] = useState<string | null>(null);

  const poll = useCallback(async () => {
    try {
      const res = await api<{ presence: PresenceValue; calls: Incoming[]; userId: string }>("/api/calls/incoming");
      setUserId(res.userId);
      setPresenceValue(res.presence);
      const ringing = res.calls.find((c) => c.status === "ringing") ?? null;
      setIncoming(ringing);
    } catch {
      // transient network error: keep the previous state
    }
  }, []);

  useEffect(() => {
    const active = presence === "online" || presence === "away" || presence === "busy";
    const first = setTimeout(() => void poll(), 0);
    const t = setInterval(() => void poll(), active ? 3000 : 15000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [poll, presence]);

  // Heartbeat keeps the creator "online"; missing heartbeats flip them offline server-side (~75 s).
  useEffect(() => {
    if (presence !== "online" && presence !== "away" && presence !== "busy") return;
    const beat = () => api("/api/creators/presence", { body: { action: "heartbeat" } }).catch(() => undefined);
    void beat();
    const t = setInterval(beat, HEARTBEAT_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void beat();
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [presence, poll]);

  useRealtime("call_sessions", userId ? `creator_user_id=eq.${userId}` : null, () => void poll(), presence !== "offline" && userId !== null);

  // Phones only allow sound after a tap. Unlock the ringtone on any tap, not just "受付開始", so it still
  // rings after a reload or when the creator went online from another page.
  useEffect(() => {
    if (presence === "offline") return;
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [presence]);

  useEffect(() => {
    if (!incoming) {
      stopRinging();
      return;
    }
    startRinging();
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearInterval(t);
      stopRinging();
    };
  }, [incoming]);

  if (!incoming || pathname.startsWith("/call/")) return null;
  const remaining = incoming.ringExpiresAt ? Math.max(0, Math.ceil((new Date(incoming.ringExpiresAt).getTime() - now) / 1000)) : 0;

  async function answer(accept: boolean) {
    if (!incoming) return;
    setBusy(true);
    stopRinging();
    try {
      if (accept) {
        await api("/api/calls/accept", { body: { sessionId: incoming.id } });
        router.push(`/call/${incoming.id}`);
      } else {
        await api("/api/calls/reject", { body: { sessionId: incoming.id } });
        toast("着信を拒否しました");
      }
      setIncoming(null);
    } catch (e) {
      toast.error(errorMessage(e));
      void poll();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="incoming-title" className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl">
        <p className="text-sm font-bold text-primary">{incoming.isReservation ? "予約の通話" : "着信"}</p>
        <UserAvatar name={incoming.nickname} src={incoming.avatarUrl} className="mx-auto mt-4 size-20 text-2xl ring-4 ring-brand/30 motion-safe:animate-pulse" />
        <h2 id="incoming-title" className="mt-3 text-xl font-bold">
          {incoming.nickname} さん
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {perMinute(incoming.pricePerMinute)}・最大{incoming.maxMinutes}分
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {incoming.previousCalls > 0 ? `これまでの通話 ${incoming.previousCalls}回` : "はじめての方"}
          {incoming.verified && "・本人確認済み"}
        </p>
        <p className="mt-3 text-sm tabular" aria-live="polite">
          あと <strong>{remaining}</strong> 秒で自動的に不在着信になります
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant="outline" size="lg" onClick={() => answer(false)} disabled={busy} className="border-destructive/40 text-destructive">
            <PhoneOff aria-hidden />
            拒否する
          </Button>
          <Button size="lg" onClick={() => answer(true)} disabled={busy}>
            <Phone aria-hidden />
            応答する
          </Button>
        </div>
      </div>
    </div>
  );
}
