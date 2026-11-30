"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { submitForReviewAction } from "@/app/(site)/creator/actions";

export function SubmitReviewButton({ disabled, resubmit = false, className }: { disabled?: boolean; resubmit?: boolean; className?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      className={className}
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          const res = await submitForReviewAction();
          if (!res.ok) {
            toast.error(res.message ?? "申請できませんでした");
            return;
          }
          toast.success(res.data?.status === "approved" ? "プロフィールが承認されました" : "審査を申請しました。結果はお知らせでお届けします");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
      {resubmit ? "修正して再申請する" : "審査を申請する"}
    </Button>
  );
}
