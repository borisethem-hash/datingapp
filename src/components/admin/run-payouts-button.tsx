"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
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

interface PayoutJobResult {
  skipped?: boolean;
  released?: number;
  payouts?: { created: number; failed: number; skipped: number };
}

/** Manually runs the payout job via POST /api/admin/payouts (normally triggered by cron). */
export function RunPayoutsButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const runJob = () =>
    start(async () => {
      try {
        const res = await api<PayoutJobResult>("/api/admin/payouts", { body: { action: "run" } });
        if (res.skipped) toast.info("別の出金処理が実行中のため、スキップしました");
        else {
          const p = res.payouts;
          toast.success(`出金処理を実行しました（報酬確定 ${res.released ?? 0}件・出金作成 ${p?.created ?? 0}件・失敗 ${p?.failed ?? 0}件）`);
        }
        setOpen(false);
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  return (
    <AlertDialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          <PlayCircle aria-hidden />
          出金処理を今すぐ実行
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>出金処理を実行しますか？</AlertDialogTitle>
          <AlertDialogDescription>
            保留期間を過ぎた報酬を確定し、最低出金額を超えた出品者への出金を作成します。通常は定期ジョブで自動実行されます。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>キャンセル</AlertDialogCancel>
          <Button onClick={runJob} disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            実行する
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
