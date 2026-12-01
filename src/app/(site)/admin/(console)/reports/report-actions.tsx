"use client";

import { useState } from "react";
import { Check, Eye, EyeOff, Loader2, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/common/native-select";
import { Field, FormError } from "@/components/forms/field";
import { ConfirmAction, ReasonDialog } from "@/components/admin/dialogs";
import { useServerAction } from "@/components/admin/use-server-action";
import { REPORT_STATUS_KEYS, reportStatus, type ReportStatus } from "@/components/admin/labels";
import { resolveAppealAction, setReviewVisibilityAction, updateReportAction } from "./actions";

export function ReportStatusDialog({ reportId, status, resolution }: { reportId: string; status: string; resolution: string | null }) {
  const [open, setOpen] = useState(false);
  const initial = (REPORT_STATUS_KEYS as readonly string[]).includes(status) ? (status as ReportStatus) : "in_review";
  const [next, setNext] = useState<ReportStatus>(initial === "open" ? "in_review" : initial);
  const [note, setNote] = useState(resolution ?? "");
  const { run, pending, error, reset } = useServerAction(updateReportAction, { success: "通報を更新しました", onSuccess: () => setOpen(false) });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Pencil aria-hidden />
          対応状況
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void run({ reportId, status: next, resolution: note.trim() || null });
          }}
        >
          <DialogHeader>
            <DialogTitle>通報の対応状況を更新</DialogTitle>
            <DialogDescription>対応メモは運営内でのみ表示されます。</DialogDescription>
          </DialogHeader>
          <Field id={`rs-${reportId}`} label="状態">
            <NativeSelect id={`rs-${reportId}`} value={next} onChange={(e) => setNext(e.target.value as ReportStatus)}>
              {REPORT_STATUS_KEYS.map((s) => (
                <option key={s} value={s}>
                  {reportStatus(s).label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id={`rn-${reportId}`} label="対応メモ">
            <Textarea id={`rn-${reportId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={4} />
          </Field>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              キャンセル
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              保存する
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function HideReviewButton({ reviewId, reportId }: { reviewId: string; reportId: string }) {
  return (
    <ConfirmAction
      trigger={
        <Button size="sm" variant="outline">
          <EyeOff aria-hidden />
          レビューを非公開
        </Button>
      }
      title="このレビューを非公開にしますか？"
      description="出品者ページから非表示になり、評価の平均からも除外されます。通報は「解決済み」になります。"
      confirmLabel="非公開にする"
      destructive
      success="レビューを非公開にしました"
      action={() => setReviewVisibilityAction({ reviewId, visible: false, reportId })}
    />
  );
}

export function RestoreReviewButton({ reviewId }: { reviewId: string }) {
  return (
    <ConfirmAction
      trigger={
        <Button size="sm" variant="outline">
          <Eye aria-hidden />
          再公開
        </Button>
      }
      title="このレビューを再公開しますか？"
      description="出品者ページに再び表示され、評価の平均にも反映されます。"
      confirmLabel="再公開する"
      success="レビューを再公開しました"
      action={() => setReviewVisibilityAction({ reviewId, visible: true })}
    />
  );
}

export function AppealButtons({ appealId, nickname }: { appealId: string; nickname: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ReasonDialog
        trigger={
          <Button size="sm">
            <Check aria-hidden />
            承認して停止を解除
          </Button>
        }
        title={`${nickname} さんの異議申し立てを承認`}
        description="承認すると利用停止が解除され、回答がユーザーに通知されます。"
        label="ユーザーへの回答"
        submitLabel="承認する"
        success="異議申し立てを承認しました"
        action={(response) => resolveAppealAction({ appealId, decision: "accepted", response })}
      />
      <ReasonDialog
        trigger={
          <Button size="sm" variant="destructive">
            <X aria-hidden />
            却下
          </Button>
        }
        title={`${nickname} さんの異議申し立てを却下`}
        description="回答がユーザーに通知されます。"
        label="ユーザーへの回答"
        submitLabel="却下する"
        destructive
        success="異議申し立てを却下しました"
        action={(response) => resolveAppealAction({ appealId, decision: "rejected", response })}
      />
    </div>
  );
}
