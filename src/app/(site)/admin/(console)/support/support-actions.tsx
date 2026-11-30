"use client";

import { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/common/native-select";
import { Field, FormError } from "@/components/forms/field";
import { useServerAction } from "@/components/admin/use-server-action";
import { SUPPORT_STATUS_KEYS, supportStatus, type SupportStatus } from "@/components/admin/labels";
import { updateTicketAction } from "./actions";

export function TicketDialog({ ticketId, subject, status, note }: { ticketId: string; subject: string; status: string; note: string | null }) {
  const [open, setOpen] = useState(false);
  const initial = (SUPPORT_STATUS_KEYS as readonly string[]).includes(status) ? (status as SupportStatus) : "open";
  const [next, setNext] = useState<SupportStatus>(initial === "open" ? "in_progress" : initial);
  const [text, setText] = useState(note ?? "");
  const { run, pending, error, reset } = useServerAction(updateTicketAction, { success: "お問い合わせを更新しました", onSuccess: () => setOpen(false) });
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
            void run({ ticketId, status: next, note: text.trim() || null });
          }}
        >
          <DialogHeader>
            <DialogTitle className="leading-snug">{subject}</DialogTitle>
            <DialogDescription>返信はメールで行い、ここには対応状況とメモを記録してください。メモは運営内でのみ表示されます。</DialogDescription>
          </DialogHeader>
          <Field id={`ts-${ticketId}`} label="状態">
            <NativeSelect id={`ts-${ticketId}`} value={next} onChange={(e) => setNext(e.target.value as SupportStatus)}>
              {SUPPORT_STATUS_KEYS.map((s) => (
                <option key={s} value={s}>
                  {supportStatus(s).label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id={`tn-${ticketId}`} label="対応メモ">
            <Textarea id={`tn-${ticketId}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={4} />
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
