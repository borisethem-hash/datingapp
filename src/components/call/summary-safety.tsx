"use client";

import { useState } from "react";
import { Ban, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BlockDialog, ReportDialog } from "@/components/safety/safety-actions";

export function SummarySafety({ sessionId, peerName, openReport }: { sessionId: string; peerName: string; openReport: boolean }) {
  const [report, setReport] = useState(openReport);
  const [block, setBlock] = useState(false);
  return (
    <div className="mt-6 flex justify-center gap-2">
      <Button variant="ghost" size="sm" onClick={() => setReport(true)}>
        <Flag aria-hidden />
        この通話を通報
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setBlock(true)}>
        <Ban aria-hidden />
        {peerName}さんをブロック
      </Button>
      <ReportDialog open={report} onOpenChange={setReport} target={{ callSessionId: sessionId }} />
      <BlockDialog open={block} onOpenChange={setBlock} target={{ callSessionId: sessionId }} name={peerName} />
    </div>
  );
}
