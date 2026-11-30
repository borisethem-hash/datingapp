"use client";

import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/schemas";

/**
 * Runs a Server Action that returns ActionResult, tracking pending state and showing a toast.
 * The action itself calls revalidatePath, so the surrounding Server Component re-renders.
 */
export function useServerAction<A extends unknown[], T>(
  action: (...args: A) => Promise<ActionResult<T>>,
  opts: { success?: string | ((data: T | undefined) => string); onSuccess?: (data: T | undefined) => void } = {},
) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const { success, onSuccess } = opts;

  const run = useCallback(
    (...args: A) =>
      new Promise<ActionResult<T>>((resolve) => {
        start(async () => {
          setError(undefined);
          setFieldErrors({});
          let res: ActionResult<T>;
          try {
            res = await action(...args);
          } catch {
            res = { ok: false, message: "通信に失敗しました。時間をおいて再度お試しください" };
          }
          if (res.ok) {
            const msg = typeof success === "function" ? success(res.data) : success;
            if (msg) toast.success(msg);
            onSuccess?.(res.data);
          } else {
            setError(res.message ?? "エラーが発生しました");
            setFieldErrors(res.fieldErrors ?? {});
            toast.error(res.message ?? "エラーが発生しました");
          }
          resolve(res);
        });
      }),
    [action, success, onSuccess],
  );

  return { run, pending, error, fieldErrors, reset: () => { setError(undefined); setFieldErrors({}); } };
}
