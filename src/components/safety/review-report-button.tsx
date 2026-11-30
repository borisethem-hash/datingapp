"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { ReportDialog } from "./safety-actions";

export function ReviewReportButton({ reviewId }: { reviewId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 rounded px-1 text-[11px] text-muted-foreground hover:text-foreground">
        <Flag className="size-3" aria-hidden />
        不適切なレビューを報告
      </button>
      <ReportDialog open={open} onOpenChange={setOpen} target={{ reviewId }} />
    </>
  );
}
