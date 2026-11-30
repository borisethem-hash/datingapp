"use client";

import { useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/forms/field";
import { useServerAction } from "@/components/admin/use-server-action";
import { yen } from "@/lib/format";
import { refundPaymentAction } from "./actions";

export function RefundDialog({ paymentId, refundable, label }: { paymentId: string; refundable: number; label: string }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(refundable));
  const [reason, setReason] = useState("");
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const { run, pending, error, fieldErrors, reset } = useServerAction(refundPaymentAction, {
    success: "返金を受け付けました",
    onSuccess: () => {
      setOpen(false);
      setReason("");
    },
  });
  const errors = { ...fieldErrors, ...localErrors };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (o) setAmount(String(refundable));
        else {
          reset();
          setLocalErrors({});
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Undo2 aria-hidden />
          返金
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(amount);
            const errs: Record<string, string> = {};
            if (!Number.isInteger(n) || n < 1) errs.amount = "返金額は1円以上の整数で入力してください";
            else if (n > refundable) errs.amount = `返金できるのは最大 ${yen(refundable)} です`;
            if (!reason.trim()) errs.reason = "返金理由を入力してください";
            setLocalErrors(errs);
            if (Object.keys(errs).length) return;
            void run({ paymentId, amount: n, reason: reason.trim() });
          }}
        >
          <DialogHeader>
            <DialogTitle>返金する</DialogTitle>
            <DialogDescription>
              {label}。返金可能額は {yen(refundable)} です。返金は決済代行サービスで即時に処理され、取り消せません。出品者報酬は返金額に応じて差し引かれます。
            </DialogDescription>
          </DialogHeader>
          <Field id={`ra-${paymentId}`} label="返金額（円）" required error={errors.amount}>
            <Input
              id={`ra-${paymentId}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={refundable}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={!!errors.amount}
            />
          </Field>
          <Field id={`rr-${paymentId}`} label="返金理由" required hint="監査ログに記録されます" error={errors.reason}>
            <Textarea id={`rr-${paymentId}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} aria-invalid={!!errors.reason} />
          </Field>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              キャンセル
            </Button>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              返金を実行
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
