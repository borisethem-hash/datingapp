"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Loader2, Share, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppConfig } from "@/components/providers/app-config";
import { api, errorMessage } from "@/lib/api-client";

type Status = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function base64UrlToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

async function getRegistration(register: boolean): Promise<ServiceWorkerRegistration | null> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing || !register) return existing ?? null;
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

/** Web Push subscribe / unsubscribe for this browser. Hidden entirely when the operator has not configured VAPID keys. */
export function PushSubscriptionCard() {
  const { vapidPublicKey } = useAppConfig();
  const [status, setStatus] = useState<Status>("checking");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!vapidPublicKey) return;
    let cancelled = false;
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) {
        if (!cancelled) setStatus(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setStatus("denied");
        return;
      }
      try {
        const reg = await getRegistration(false);
        const sub = await reg?.pushManager.getSubscription();
        if (!cancelled) setStatus(sub ? "on" : "off");
      } catch {
        if (!cancelled) setStatus("off");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vapidPublicKey]);

  if (!vapidPublicKey) return null;

  async function enable() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        toast.error("通知が許可されませんでした");
        return;
      }
      const reg = await getRegistration(true);
      if (!reg) throw new Error("通知の準備ができませんでした");
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(vapidPublicKey!) }));
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("通知の登録情報を取得できませんでした");
      await api("/api/notifications/push", { body: { subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } } } });
      setStatus("on");
      toast.success("この端末で通知を受け取れるようになりました");
      reg.showNotification("通知が有効になりました", { body: "着信や予約のお知らせをこの端末にお届けします。", icon: "/icon.svg", tag: "push-enabled" }).catch(() => undefined);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await getRegistration(false);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await api("/api/notifications/push", { method: "DELETE", body: { endpoint: sub.endpoint } }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setStatus("off");
      toast.success("この端末への通知を停止しました");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-white p-4 shadow-card sm:flex-row sm:items-center">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-primary">
        {status === "on" ? <BellRing className="size-5" aria-hidden /> : status === "ios-install" ? <Smartphone className="size-5" aria-hidden /> : <BellOff className="size-5" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 text-sm" aria-live="polite">
        <p className="font-bold">この端末のプッシュ通知</p>
        {status === "checking" && <p className="text-xs text-muted-foreground">確認しています…</p>}
        {status === "on" && <p className="text-xs leading-5 text-muted-foreground">有効です。着信や予約のお知らせが、このブラウザに届きます。</p>}
        {status === "off" && <p className="text-xs leading-5 text-muted-foreground">有効にすると、サイトを開いていないときも着信や予約のお知らせを受け取れます。</p>}
        {status === "denied" && <p className="text-xs leading-5 text-warning">ブラウザの設定で通知がブロックされています。サイトの設定から通知を「許可」に変更してください。</p>}
        {status === "unsupported" && <p className="text-xs leading-5 text-muted-foreground">お使いのブラウザはプッシュ通知に対応していません。メール通知をご利用ください。</p>}
        {status === "ios-install" && (
          <p className="text-xs leading-5 text-muted-foreground">
            iPhone・iPadでは、Safariの共有ボタン
            <Share className="mx-0.5 inline size-3.5 align-[-2px]" aria-label="共有" />
            から「ホーム画面に追加」し、追加したアイコンから開くと通知を有効にできます。
          </p>
        )}
      </div>
      {(status === "off" || status === "on") && (
        <Button variant={status === "on" ? "outline" : "default"} className="shrink-0 rounded-full" disabled={busy} onClick={status === "on" ? disable : enable}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {status === "on" ? "通知を停止する" : "通知を受け取る"}
        </Button>
      )}
    </div>
  );
}
