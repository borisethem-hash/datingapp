"use client";

import { useTransition } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { openPayoutDashboardAction } from "@/app/(site)/creator/actions";

/** Opens the payment provider's hosted payout dashboard (bank account, transfer history). */
export function PayoutDashboardButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="rounded-full"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await openPayoutDashboardAction();
          if (!res.ok || !res.data) {
            toast.error(res.message ?? "管理画面を開けませんでした");
            return;
          }
          window.location.assign(res.data.url);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ExternalLink aria-hidden />}
      口座・振込の管理画面を開く
    </Button>
  );
}
