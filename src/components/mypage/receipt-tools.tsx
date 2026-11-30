"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <Button type="button" onClick={() => window.print()} className="rounded-full print:hidden">
      <Printer aria-hidden />
      印刷・PDFで保存
    </Button>
  );
}

/** Editable addressee (宛名). Printed as plain text; not stored anywhere. */
export function ReceiptRecipient({ initial }: { initial: string }) {
  const [name, setName] = useState(initial);
  return (
    <div className="flex items-end gap-2 border-b-2 border-foreground/80 pb-1">
      <label htmlFor="receipt-recipient" className="sr-only">
        宛名
      </label>
      <input
        id="receipt-recipient"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={60}
        placeholder="宛名を入力"
        className="min-w-0 flex-1 bg-transparent text-lg font-bold outline-none placeholder:font-normal placeholder:text-muted-foreground/70 focus-visible:bg-brand-soft/60 print:placeholder:text-transparent"
      />
      <span className="shrink-0 text-lg font-bold">様</span>
    </div>
  );
}
