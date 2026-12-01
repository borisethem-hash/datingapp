import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-[60dvh] w-full max-w-md place-items-center px-4 py-16 text-center">
      <div>
        <SearchX className="mx-auto size-10 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-xl font-bold">ページが見つかりません</h1>
        <p className="mt-2 text-sm text-muted-foreground">URL が間違っているか、ページが非公開・削除された可能性があります。</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/">トップへ戻る</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/creators">出品者をさがす</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
