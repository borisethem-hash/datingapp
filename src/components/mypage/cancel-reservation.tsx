"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarX2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { api, errorMessage } from "@/lib/api-client";

export function CancelReservationButton({
  id,
  status,
  startAt,
  whenLabel,
  creatorName,
  freeCancelHours,
}: {
  id: string;
  status: string;
  startAt: string;
  whenLabel: string;
  creatorName: string;
  freeCancelHours: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [late, setLate] = useState(false);
  const [pending, start] = useTransition();

  function onOpenChange(next: boolean) {
    if (next) {
      // Evaluated when the dialog opens so the notice matches the server-side rule at that moment.
      setLate(status === "confirmed" && new Date(startAt).getTime() - Date.now() < freeCancelHours * 3600_000);
    }
    if (!pending) setOpen(next);
  }

  function confirm() {
    start(async () => {
      try {
        const res = await api<{ late: boolean }>("/api/reservations", { method: "PATCH", body: { id, action: "cancel", reason: reason.trim() || null } });
        setOpen(false);
        toast.success(res.late ? "予約をキャンセルしました（直前のキャンセルとして記録されました）" : "予約をキャンセルしました");
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground">
          <CalendarX2 aria-hidden />
          キャンセル
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>予約をキャンセルしますか？</AlertDialogTitle>
          <AlertDialogDescription>
            {creatorName}さん・{whenLabel}の予約をキャンセルします。キャンセルした予約は元に戻せません。
          </AlertDialogDescription>
        </AlertDialogHeader>
        {status === "pending" ? (
          <p className="rounded-lg bg-success-soft p-3 text-xs leading-5 text-success">承認待ちの予約は、いつでも無料でキャンセルできます。</p>
        ) : late ? (
          <p className="rounded-lg bg-warning-soft p-3 text-xs leading-5 text-warning">
            無料キャンセルの期限（開始{freeCancelHours}時間前）を過ぎています。キャンセル料はかかりませんが、直前のキャンセルとして記録され、続く場合は予約機能のご利用を制限することがあります。
          </p>
        ) : (
          <p className="rounded-lg bg-success-soft p-3 text-xs leading-5 text-success">開始{freeCancelHours}時間前までのため、無料でキャンセルできます。</p>
        )}
        <label className="grid gap-1.5 text-sm">
          <span className="font-bold">
            キャンセルの理由<span className="ml-1 text-xs font-normal text-muted-foreground">任意・出品者に伝わります</span>
          </span>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={3} className="bg-white" placeholder="例：急な予定が入ってしまったため" />
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>戻る</AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            キャンセルする
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
