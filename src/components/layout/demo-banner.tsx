import Link from "next/link";
import { FlaskConical } from "lucide-react";

export function DemoBanner() {
  return (
    <div className="bg-warning-soft text-warning">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-1.5 text-xs">
        <FlaskConical className="size-3.5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1">
          <strong>デモモード</strong>：表示中の出品者・レビュー・売上はすべて架空です。決済・通話・報酬は疑似処理で、実際の請求や送金は発生しません。
        </p>
        <Link href="/demo" className="shrink-0 font-bold underline underline-offset-2">
          デモの使い方
        </Link>
      </div>
    </div>
  );
}
