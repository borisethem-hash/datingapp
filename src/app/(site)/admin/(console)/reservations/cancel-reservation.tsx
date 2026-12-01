"use client";

import { CalendarX2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReasonDialog } from "@/components/admin/dialogs";
import { cancelReservationAction } from "./actions";

export function CancelReservationButton({ id, label }: { id: string; label: string }) {
  return (
    <ReasonDialog
      trigger={
        <Button size="sm" variant="outline">
          <CalendarX2 aria-hidden />
          キャンセル
        </Button>
      }
      title="予約をキャンセル"
      description={`${label}。購入者・出品者の双方に理由とともに通知されます（どちらにもペナルティはありません）。`}
      label="キャンセルの理由"
      maxLength={300}
      submitLabel="キャンセルする"
      destructive
      success="予約をキャンセルしました"
      action={(reason) => cancelReservationAction({ id, reason })}
    />
  );
}
