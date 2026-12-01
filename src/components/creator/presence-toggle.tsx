"use client";

import { useState } from "react";
import { Coffee, Loader2, PhoneCall, PhoneOff, Radio } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api-client";
import { setPresenceValue, usePresenceValue, type PresenceValue } from "@/lib/presence-store";
import { cn } from "@/lib/utils";

type Kind = "online" | "away" | "offline";
type Presence = "online" | "offline" | "busy" | "away";

const OPTIONS: { value: Kind; label: string; icon: typeof Radio; active: string }[] = [
  { value: "online", label: "受付中", icon: Radio, active: "bg-success text-white shadow-sm" },
  { value: "away", label: "離席中", icon: Coffee, active: "bg-highlight text-highlight-foreground shadow-sm" },
  { value: "offline", label: "受付停止", icon: PhoneOff, active: "bg-foreground text-background shadow-sm" },
];

const HEADLINE: Record<Presence, { title: string; body: string; tone: string }> = {
  online: { title: "受付中", body: "通話の申し込みを受け付けています。", tone: "bg-success-soft text-success" },
  away: { title: "離席中", body: "今すぐの通話は受け付けません。", tone: "bg-highlight-soft text-highlight-foreground" },
  offline: { title: "受付停止中", body: "今すぐの通話は受け付けません。", tone: "bg-secondary text-foreground" },
  busy: { title: "通話中", body: "通話が終わると元の状態に戻ります。", tone: "bg-danger-soft text-destructive" },
};

/**
 * Creator availability switch. The global CreatorCallListener keeps the heartbeat alive while
 * online, so we push the new value into the shared presence store as well.
 */
export function PresenceToggle({ initial, canGoOnline, blockedReason }: { initial: Presence; canGoOnline: boolean; blockedReason?: string }) {
  const shared = usePresenceValue();
  const [local, setLocal] = useState<Presence>(initial);
  const [pending, setPending] = useState<Kind | null>(null);
  const presence: Presence = shared !== "unknown" ? shared : local;

  async function change(action: Kind) {
    if (action === presence || pending) return;
    setPending(action);
    try {
      const res = await api<{ presence: PresenceValue }>("/api/creators/presence", { body: { action } });
      const next = (res.presence === "unknown" ? action : res.presence) as Presence;
      setLocal(next);
      setPresenceValue(next);
      toast.success(action === "online" ? "受付を開始しました" : action === "away" ? "離席中にしました" : "受付を停止しました");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  const head = HEADLINE[presence];
  return (
    <div className="grid gap-3">
      <div className={cn("flex items-center gap-3 rounded-xl p-3", head.tone)}>
        <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-white/70">
          {presence === "busy" ? <PhoneCall className="size-5" aria-hidden /> : <Radio className="size-5" aria-hidden />}
          {presence === "online" && <span className="absolute top-1 right-1 size-2.5 animate-pulse rounded-full bg-online motion-reduce:animate-none" aria-hidden />}
        </span>
        <div className="min-w-0" aria-live="polite">
          <p className="font-heading font-bold">{head.title}</p>
          <p className="text-xs opacity-90">{head.body}</p>
        </div>
      </div>
      <div role="radiogroup" aria-label="受付状態" className="grid grid-cols-3 gap-1 rounded-full bg-secondary p-1">
        {OPTIONS.map((o) => {
          const selected = presence === o.value;
          const disabled = presence === "busy" || pending !== null || (!canGoOnline && o.value !== "offline");
          const Icon = o.icon;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled && !selected}
              onClick={() => change(o.value)}
              className={cn(
                "inline-flex h-11 items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-colors disabled:opacity-50",
                selected ? o.active : "text-muted-foreground hover:bg-white",
              )}
            >
              {pending === o.value ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Icon className="size-4" aria-hidden />}
              {o.label}
            </button>
          );
        })}
      </div>
      {!canGoOnline && blockedReason ? (
        <p className="text-xs text-muted-foreground">{blockedReason}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          受付中はこのページを開いたままにしてください（閉じると約1分で受付停止）。
        </p>
      )}
    </div>
  );
}
