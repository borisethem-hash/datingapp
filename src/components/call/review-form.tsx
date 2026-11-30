"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { submitReviewAction } from "@/app/actions/reviews";
import { cn } from "@/lib/utils";

export function ReviewForm({ sessionId }: { sessionId: string }) {
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const router = useRouter();
  return (
    <form
      className="mt-3 grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (rating === 0) {
          setError("評価（星の数）を選択してください");
          return;
        }
        start(async () => {
          const res = await submitReviewAction(sessionId, rating, body);
          if (!res.ok) {
            setError(res.message);
            return;
          }
          toast.success("レビューを投稿しました");
          router.refresh();
        });
      }}
    >
      <fieldset>
        <legend className="sr-only">評価</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="rating" value={n} className="peer sr-only" checked={rating === n} onChange={() => setRating(n)} />
              <Star className={cn("size-9 peer-focus-visible:outline-2", n <= rating ? "fill-highlight text-highlight" : "text-muted-foreground/50")} aria-hidden />
              <span className="sr-only">{n}つ星</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1 text-sm">
        <span className="font-bold">コメント（任意）</span>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={4} placeholder="通話の感想をお書きください（個人情報や連絡先は書かないでください）" />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        レビューを投稿する
      </Button>
    </form>
  );
}
