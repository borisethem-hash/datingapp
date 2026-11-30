"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/forms/field";
import type { ActionResult } from "@/lib/schemas";
import { useServerAction } from "./use-server-action";

/** Confirmation dialog for a one-click Server Action. Stays open (with a spinner) until it completes. */
export function ConfirmAction({
  trigger,
  title,
  description,
  confirmLabel = "実行する",
  destructive = false,
  success = "完了しました",
  action,
}: {
  trigger: React.ReactElement;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  success?: string;
  action: () => Promise<ActionResult<unknown>>;
}) {
  const [open, setOpen] = useState(false);
  const { run, pending, error, reset } = useServerAction(action, { success, onSuccess: () => setOpen(false) });
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (!o) reset();
      }}
    >
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <FormError message={error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>キャンセル</AlertDialogCancel>
          <Button variant={destructive ? "destructive" : "default"} disabled={pending} onClick={() => void run()}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Dialog asking for a free-text reason / note, then running a Server Action with it. */
export function ReasonDialog({
  trigger,
  title,
  description,
  label = "理由",
  hint,
  placeholder,
  required = true,
  maxLength = 1000,
  submitLabel = "送信する",
  destructive = false,
  success = "完了しました",
  initialValue = "",
  action,
}: {
  trigger: React.ReactElement;
  title: string;
  description?: React.ReactNode;
  label?: string;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  submitLabel?: string;
  destructive?: boolean;
  success?: string;
  initialValue?: string;
  action: (text: string) => Promise<ActionResult<unknown>>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(initialValue);
  const [localError, setLocalError] = useState<string>();
  const { run, pending, error, reset } = useServerAction(action, {
    success,
    onSuccess: () => {
      setOpen(false);
      setText(initialValue);
    },
  });
  const id = `reason-${title.replace(/\s/g, "")}`;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (!o) {
          reset();
          setLocalError(undefined);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (required && !text.trim()) {
              setLocalError(`${label}を入力してください`);
              return;
            }
            setLocalError(undefined);
            void run(text.trim());
          }}
          noValidate
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <Field id={id} label={label} required={required} hint={hint} error={localError}>
            <Textarea
              id={id}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={maxLength}
              rows={4}
              placeholder={placeholder}
              aria-invalid={!!localError}
            />
          </Field>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              キャンセル
            </Button>
            <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
