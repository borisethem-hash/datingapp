"use client";

import { useEffect } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shared fallback for unexpected errors. Shows only the error id, never internals. */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <div className="mx-auto grid w-full max-w-md place-items-center px-4 py-16 text-center">
      <div>
        <TriangleAlert className="mx-auto size-10 text-warning" aria-hidden />
        <h1 className="mt-4 text-xl font-bold">ページを表示できませんでした</h1>
        <p className="mt-2 text-sm text-muted-foreground">一時的な問題が発生しました。時間をおいて、もう一度お試しください。</p>
        {digest && <p className="mt-2 text-xs text-muted-foreground">エラーID: {digest}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => retry()}>もう一度試す</Button>
          <Button asChild variant="outline">
            <Link href="/">トップへ戻る</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
