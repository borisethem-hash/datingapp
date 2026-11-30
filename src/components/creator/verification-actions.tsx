"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api-client";

/** Starts / resumes the hosted onboarding (Stripe Connect, or the simulated flow in demo mode). */
export function StartOnboardingButton({ label, className, variant = "default" }: { label: string; className?: string; variant?: "default" | "outline" }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="lg"
      variant={variant}
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await api<{ url: string }>("/api/connect/onboarding", { method: "POST" });
          window.location.assign(res.url);
        } catch (e) {
          toast.error(errorMessage(e));
          setBusy(false);
        }
      }}
    >
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ExternalLink aria-hidden />}
      {busy ? "手続きページへ移動中…" : label}
    </Button>
  );
}

/** Re-reads the connected account from the provider and refreshes the page. */
export function RefreshStatusButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="rounded-full"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api("/api/connect/status");
          router.refresh();
          toast.success("最新の状態に更新しました");
        } catch (e) {
          toast.error(errorMessage(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <RefreshCw className={busy ? "animate-spin" : undefined} aria-hidden />
      状態を更新
    </Button>
  );
}
