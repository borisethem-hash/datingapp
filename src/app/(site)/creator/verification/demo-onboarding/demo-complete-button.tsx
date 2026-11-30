"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/forms/field";
import { completeDemoOnboardingAction } from "./actions";

export function DemoCompleteButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="grid gap-2">
      <FormError message={error} />
      <Button
        type="button"
        size="lg"
        className="w-full rounded-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(undefined);
            const res = await completeDemoOnboardingAction();
            if (res && !res.ok) setError(res.message);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <CircleCheck aria-hidden />}
        本人確認を完了する（デモ）
      </Button>
    </div>
  );
}
