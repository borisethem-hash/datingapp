"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api-client";

/** Runs the reconcile job immediately (normally every minute). */
export function RunReconcileButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const res = await api<{ skipped?: boolean; errors?: string[] }>("/api/admin/jobs", { body: { job: "reconcile" } });
            if (res.skipped) toast.info("別の処理が実行中のため、スキップしました");
            else if (res.errors?.length) toast.error(`一部の処理に失敗しました：${res.errors[0]}`);
            else toast.success("定期整合処理を実行しました");
            router.refresh();
          } catch (e) {
            toast.error(errorMessage(e));
          }
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
      整合処理を今すぐ実行
    </Button>
  );
}
