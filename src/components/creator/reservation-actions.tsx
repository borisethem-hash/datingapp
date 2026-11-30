"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api-client";

type Action = "confirm" | "reject" | "cancel";

const DIALOG: Record<Exclude<Action, "confirm">, { title: string; description: string; placeholder: string; button: string; done: string }> = {
  reject: {
    title: "この予約申請をお断りしますか？",
    description: "購入者に通知されます。理由は任意ですが、伝えると丁寧です（購入者に表示されます）。",
    placeholder: "例：その時間は都合がつかなくなりました",
    button: "お断りする",
    done: "予約申請をお断りしました",
  },
  cancel: {
    title: "確定済みの予約をキャンセルしますか？",
    description: "購入者に通知されます。楽しみにしている方のため、やむを得ない場合のみキャンセルしてください。",
    placeholder: "例：体調不良のため",
    button: "予約をキャンセルする",
    done: "予約をキャンセルしました",
  },
};

export function ReservationActions({ id, status, label }: { id: string; status: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [dialog, setDialog] = useState<Exclude<Action, "confirm"> | null>(null);
  const [reason, setReason] = useState("");

  async function run(action: Action, why?: string) {
    setBusy(action);
    try {
      await api("/api/reservations", { method: "PATCH", body: { id, action, reason: why?.trim() || null } });
      toast.success(action === "confirm" ? "予約を承認しました" : DIALOG[action].done);
      setDialog(null);
      setReason("");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (status !== "pending" && status !== "confirmed") return null;
  const d = dialog ? DIALOG[dialog] : null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {status === "pending" ? (
          <>
            <Button size="sm" className="rounded-full" onClick={() => run("confirm")} disabled={busy !== null} aria-label={`${label}の予約を承認`}>
              {busy === "confirm" ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
              承認する
            </Button>
            <Button size="sm" variant="outline" className="rounded-full" onClick={() => setDialog("reject")} disabled={busy !== null} aria-label={`${label}の予約をお断り`}>
              <X aria-hidden />
              お断りする
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" className="rounded-full text-muted-foreground hover:text-destructive" onClick={() => setDialog("cancel")} disabled={busy !== null} aria-label={`${label}の予約をキャンセル`}>
            キャンセル
          </Button>
        )}
      </div>
      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        {d && dialog && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{d.title}</DialogTitle>
              <DialogDescription>{d.description}</DialogDescription>
            </DialogHeader>
            <p className="rounded-lg bg-secondary p-2.5 text-sm font-bold tabular">{label}</p>
            <label className="grid gap-1.5 text-sm">
              <span className="font-bold">理由（任意）</span>
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={3} placeholder={d.placeholder} />
            </label>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                戻る
              </Button>
              <Button variant="destructive" onClick={() => run(dialog, reason)} disabled={busy !== null}>
                {busy === dialog && <Loader2 className="animate-spin" aria-hidden />}
                {d.button}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
