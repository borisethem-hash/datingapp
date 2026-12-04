"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Mic, MicOff, PhoneOff, ShieldAlert, Speaker, TriangleAlert, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/common/user-avatar";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { api, errorMessage } from "@/lib/api-client";
import { clock, perMinute, yen } from "@/lib/format";
import { useVoice } from "./use-voice";
import type { CallView } from "@/server/services/calls";

const LIVE = ["accepted", "connecting", "active", "reconnecting"];

export function CallScreen({ initial }: { initial: CallView }) {
  const router = useRouter();
  const [view, setView] = useState<CallView>(initial);
  const [polledAt, setPolledAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const warned = useRef(false);
  const live = LIVE.includes(view.status);
  const voice = useVoice(view.id, live);

  const poll = useCallback(async () => {
    try {
      const v = await api<CallView>(`/api/calls/status?sessionId=${view.id}`);
      setView(v);
      setPolledAt(Date.now());
    } catch {
      // keep last state; network may be reconnecting
    }
  }, [view.id]);

  useEffect(() => {
    const t = setInterval(() => void poll(), 2000);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(t);
      clearInterval(tick);
    };
  }, [poll]);

  useEffect(() => {
    if (!live) {
      voice.leave();
      router.replace(`/call/${view.id}/summary`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react only to status changes
  }, [live, view.id]);

  useEffect(() => {
    if (view.limitWarning && !warned.current) {
      warned.current = true;
      toast.warning(`まもなく最大通話時間（${view.maxMinutes}分）に達します`, { duration: 8000 });
      navigator.vibrate?.(200);
    }
  }, [view.limitWarning, view.maxMinutes]);

  // Keep the screen awake during the call (reduces drops caused by the phone locking).
  useEffect(() => {
    if (!live || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request("screen");
      } catch {
        lock = null;
      }
    };
    void acquire();
    const onVisible = () => document.visibilityState === "visible" && void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, [live]);

  useEffect(() => {
    if (view.status !== "active") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [view.status]);

  async function end(emergency = false) {
    setEnding(true);
    try {
      await api("/api/calls/end", { body: { sessionId: view.id, emergency } });
      voice.leave();
      router.replace(`/call/${view.id}/summary${emergency ? "?report=1" : ""}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setEnding(false);
    }
  }

  // Local display interpolates between server polls; billing always uses server-side measurement.
  const elapsedSincePoll = view.status === "active" ? Math.max(0, Math.floor((now - polledAt) / 1000)) : 0;
  const seconds = Math.min(view.connectedSeconds + elapsedSincePoll, view.maxMinutes * 60);
  const billedMinutes = seconds === 0 ? 0 : Math.ceil(seconds / 60);
  const amount = Math.min(billedMinutes, view.maxMinutes) * view.pricePerMinute;
  const remaining = Math.max(0, view.maxMinutes * 60 - seconds);
  const reconnectLeft = view.reconnectDeadlineAt ? Math.max(0, Math.ceil((new Date(view.reconnectDeadlineAt).getTime() - now) / 1000)) : null;

  const statusText =
    view.status === "active"
      ? "通話中"
      : view.status === "reconnecting"
        ? `${voice.media === "connected" ? "相手の接続を待っています" : "再接続しています"}${reconnectLeft !== null ? `（あと${reconnectLeft}秒・この間の料金はかかりません）` : ""}`
        : voice.media === "connecting"
          ? "接続しています…"
          : "相手の参加を待っています…";

  return (
    <div className="bg-seigaiha flex min-h-dvh flex-col bg-ink text-white [--seigaiha-color:white] [--seigaiha-opacity:0.05] [--seigaiha-size:56px]">
      {/* Night sky with a sakura-pink glow behind the other person's picture. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-96"
        style={{ backgroundImage: "radial-gradient(30rem 18rem at 50% 0%, color-mix(in oklab, var(--brand) 42%, transparent), transparent 72%)" }}
      />
      {view.isDemo && (
        <p className="relative flex items-center justify-center gap-1.5 bg-warning-soft px-3 py-1 text-center text-xs text-warning">
          <FlaskConical className="size-3.5" aria-hidden />
          デモ通話：音声は相手に送信されません（料金・時間計測は本番と同じ仕組みで動作します）
        </p>
      )}
      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between text-xs text-white/70">
          <span className="inline-flex items-center gap-1">
            {voice.media === "connected" ? <Wifi className="size-3.5" aria-hidden /> : <WifiOff className="size-3.5" aria-hidden />}
            {voice.media === "connected" ? "接続良好" : voice.media === "reconnecting" ? "再接続中" : voice.media === "error" ? "接続エラー" : "接続中"}
          </span>
          <span>{perMinute(view.pricePerMinute)}</span>
        </div>

        <div className="mt-10 flex flex-col items-center text-center">
          <UserAvatar name={view.peer.nickname} src={view.peer.avatarUrl} className="size-28 text-3xl ring-4 ring-white/10" />
          <h1 className="mt-4 text-xl font-bold">{view.peer.nickname} さん</h1>
          <p className="mt-1 text-sm text-white/75" aria-live="polite">
            {statusText}
          </p>
          <p className="mt-6 text-5xl font-bold tabular" aria-label={`通話時間 ${clock(seconds)}`}>
            {clock(seconds)}
          </p>
          <dl className="mt-6 grid w-full grid-cols-2 gap-3 text-left">
            <div className="rounded-lg bg-white/10 p-3">
              <dt className="text-xs text-white/70">{view.role === "creator" ? "現在の売上" : "現在の利用料金"}</dt>
              <dd className="text-lg font-bold tabular">{yen(amount)}</dd>
            </div>
            <div className="rounded-lg bg-white/10 p-3">
              <dt className="text-xs text-white/70">残り利用可能時間</dt>
              <dd className="text-lg font-bold tabular">{clock(remaining)}</dd>
            </div>
          </dl>
          {view.limitWarning && (
            <p role="alert" className="mt-4 flex w-full items-center gap-2 rounded-lg bg-highlight px-3 py-2 text-sm font-bold text-highlight-foreground">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              まもなく最大通話時間に達し、自動で終了します
            </p>
          )}
          {voice.error && (
            <p role="alert" className="mt-4 w-full rounded-lg bg-[#5c1d1d] px-3 py-2 text-sm">
              {voice.error}
            </p>
          )}
          {voice.canRejoin && voice.media !== "connected" && voice.media !== "connecting" && live && (
            <button type="button" onClick={voice.rejoin} className="mt-3 w-full rounded-lg bg-white px-3 py-2.5 text-sm font-bold text-ink">
              再接続する
            </button>
          )}
          {voice.audioBlocked && voice.media === "connected" && (
            <button type="button" onClick={voice.enableAudio} className="mt-4 w-full rounded-lg bg-white px-3 py-2.5 text-sm font-bold text-ink">
              タップして音声をオンにする
            </button>
          )}
        </div>

        <div className="mt-auto pt-8">
          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={voice.toggleMute}
              aria-pressed={voice.muted}
              className="flex flex-col items-center gap-1 text-xs"
              disabled={voice.media !== "connected"}
            >
              <span className={`grid size-14 place-items-center rounded-full ${voice.muted ? "bg-white text-ink" : "bg-white/15"}`}>
                {voice.muted ? <MicOff className="size-6" aria-hidden /> : <Mic className="size-6" aria-hidden />}
              </span>
              {voice.muted ? "ミュート中" : "ミュート"}
            </button>
            <button type="button" onClick={() => setConfirmEnd(true)} disabled={ending} className="flex flex-col items-center gap-1 text-xs">
              <span className="grid size-18 place-items-center rounded-full bg-[#E5484D] shadow-lg">
                <PhoneOff className="size-8" aria-hidden />
              </span>
              通話終了
            </button>
            <button type="button" onClick={() => setReportOpen(true)} className="flex flex-col items-center gap-1 text-xs">
              <span className="grid size-14 place-items-center rounded-full bg-white/15">
                <ShieldAlert className="size-6" aria-hidden />
              </span>
              通報・緊急終了
            </button>
          </div>
          {voice.canSelectOutput && voice.outputs.length > 1 && (
            <label className="mt-6 flex items-center justify-center gap-2 text-xs text-white/80">
              <Speaker className="size-4" aria-hidden />
              音声出力先
              <select onChange={(e) => voice.selectOutput(e.target.value)} className="max-w-48 rounded bg-white/10 px-2 py-1 text-white">
                {voice.outputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId} className="text-black">
                    {d.label || "既定のスピーカー"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="mt-5 text-center text-[11px] text-white/60">通話は録音されません。電話番号や連絡先は相手に表示されません。</p>
        </div>
      </div>

      <AlertDialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>通話を終了しますか？</AlertDialogTitle>
            <AlertDialogDescription>終了時点までの通話時間（1分未満切り上げ）で料金が確定します。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>通話を続ける</AlertDialogCancel>
            <AlertDialogAction onClick={() => void end(false)} className="bg-destructive text-white hover:bg-destructive/90">
              終了する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <EmergencyReport open={reportOpen} onOpenChange={setReportOpen} sessionId={view.id} onEnd={() => end(true)} />
    </div>
  );
}

function EmergencyReport({ open, onOpenChange, onEnd }: { open: boolean; onOpenChange: (v: boolean) => void; sessionId: string; onEnd: () => Promise<void> }) {
  return (
    <>
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>通報・緊急終了</AlertDialogTitle>
            <AlertDialogDescription>
              すぐに通話を終了し、運営に通報できます。身の危険を感じる場合は警察（110番）に連絡してください。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            <Button
              variant="destructive"
              onClick={async () => {
                onOpenChange(false);
                await onEnd();
              }}
            >
              今すぐ通話を終了して通報する
            </Button>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>閉じる</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
