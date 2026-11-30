"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <div className="rounded-2xl border border-border/80 bg-white p-8 text-center shadow-card">
      <TriangleAlert className="mx-auto size-10 text-warning" aria-hidden />
      <h1 className="mt-3 text-lg font-bold">データを読み込めませんでした</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        データベースや外部サービスの設定・接続状況を確認してから、再度お試しください。
      </p>
      {digest && <p className="mt-2 text-xs text-muted-foreground">エラーID: {digest}</p>}
      <Button className="mt-5" onClick={() => retry()}>
        再読み込み
      </Button>
    </div>
  );
}
