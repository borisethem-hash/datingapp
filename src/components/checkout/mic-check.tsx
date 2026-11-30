"use client";

import { useState } from "react";
import { CircleCheck, Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export type MicState = "unknown" | "granted" | "denied" | "unsupported";

/** Asks for microphone permission before any payment is authorised (no audio is recorded). */
export function MicCheck({ state, onChange }: { state: MicState; onChange: (s: MicState) => void }) {
  const [busy, setBusy] = useState(false);
  async function check() {
    if (!navigator.mediaDevices?.getUserMedia) {
      onChange("unsupported");
      return;
    }
    setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.getTracks().forEach((t) => t.stop());
      onChange("granted");
    } catch {
      onChange("denied");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-lg border p-4">
      <p className="flex items-center gap-2 text-sm font-bold">
        {state === "granted" ? <CircleCheck className="size-4 text-success" aria-hidden /> : <Mic className="size-4" aria-hidden />}
        マイクの確認
      </p>
      {state === "granted" ? (
        <p className="mt-1 text-sm text-success">マイクを利用できます。</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-foreground">通話にはマイクの使用許可が必要です。会話が録音されることはありません。</p>
          {state === "denied" && (
            <p className="mt-2 flex items-start gap-1.5 rounded-md bg-danger-soft p-2 text-xs text-destructive" role="alert">
              <MicOff className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              マイクが許可されていません。ブラウザのアドレスバー（iPhoneは「設定 &gt; Safari &gt; マイク」）からこのサイトのマイクを許可して、もう一度お試しください。
            </p>
          )}
          {state === "unsupported" && (
            <p className="mt-2 text-xs text-destructive" role="alert">
              このブラウザはマイクに対応していません。最新のChrome / Safari / Edgeをご利用ください。
            </p>
          )}
          <Button type="button" variant="outline" className="mt-3" onClick={check} disabled={busy}>
            <Mic aria-hidden />
            マイクを確認する
          </Button>
        </>
      )}
    </div>
  );
}
