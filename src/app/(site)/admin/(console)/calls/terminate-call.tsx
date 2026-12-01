"use client";

import { PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReasonDialog } from "@/components/admin/dialogs";
import { terminateCallAction } from "./actions";

export function TerminateCallButton({ callId, label }: { callId: string; label: string }) {
  return (
    <ReasonDialog
      trigger={
        <Button size="sm" variant="destructive">
          <PhoneOff aria-hidden />
          強制終了
        </Button>
      }
      title="通話を強制終了"
      description={`${label}。接続済みの場合はこの時点までの通話時間で料金が確定し、未接続の場合は請求されません。理由は双方に通知されます。`}
      label="終了の理由"
      maxLength={300}
      submitLabel="強制終了する"
      destructive
      success="通話を終了しました"
      action={(reason) => terminateCallAction({ callId, reason })}
    />
  );
}
