"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { updateCreatorPriceAction } from "@/app/(site)/creator/actions";
import { yen } from "@/lib/format";

export function PriceForm({
  current,
  min,
  max,
  step,
  creatorShareBps,
}: {
  current: number;
  min: number;
  max: number;
  step: number;
  /** Share of the gross amount the creator keeps, in basis points (after platform / payment fees). */
  creatorShareBps: number;
}) {
  const router = useRouter();
  const [value, setValue] = useState(String(current));
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= min && n <= max && n % step === 0;
  const tenMinutes = valid ? n * 10 : 0;
  const net = Math.floor((tenMinutes * creatorShareBps) / 10000);

  function bump(delta: number) {
    const base = Number.isFinite(n) ? n : current;
    const next = Math.min(max, Math.max(min, Math.round((base + delta) / step) * step));
    setValue(String(next));
    setError(undefined);
  }

  return (
    <form
      className="grid gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) {
          setError(`${min.toLocaleString("ja-JP")}〜${max.toLocaleString("ja-JP")}円の範囲で、${step}円単位で入力してください`);
          return;
        }
        start(async () => {
          const res = await updateCreatorPriceAction(n);
          if (!res.ok) {
            setError(res.fieldErrors?.price ?? res.message);
            return;
          }
          toast.success(`料金を${n.toLocaleString("ja-JP")}円/分に変更しました`);
          router.refresh();
        });
      }}
    >
      <label htmlFor="price" className="text-sm font-bold">
        1分あたりの料金
      </label>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" onClick={() => bump(-step)} disabled={pending || n <= min} aria-label={`${step}円下げる`}>
          <Minus aria-hidden />
        </Button>
        <div className="relative flex-1">
          <input
            id="price"
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(undefined);
            }}
            aria-invalid={!!error}
            aria-describedby="price-hint"
            className="h-12 w-full rounded-lg border border-input bg-white pr-14 pl-4 text-right font-heading text-xl font-bold tabular outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          />
          <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm text-muted-foreground">円/分</span>
        </div>
        <Button type="button" variant="outline" size="icon" onClick={() => bump(step)} disabled={pending || n >= max} aria-label={`${step}円上げる`}>
          <Plus aria-hidden />
        </Button>
      </div>
      <p id="price-hint" className={error ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
        {error ?? `${min.toLocaleString("ja-JP")}〜${max.toLocaleString("ja-JP")}円・${step}円単位で設定できます`}
      </p>
      {valid && (
        <p className="rounded-xl bg-highlight-soft p-3 text-xs">
          10分話すと通話料金 <strong className="tabular">{yen(tenMinutes)}</strong>・あなたの報酬は約 <strong className="text-primary tabular">{yen(net)}</strong>
        </p>
      )}
      <p className="text-xs text-muted-foreground">変更は新しい通話・予約から適用されます。確定済みの予約は予約時の料金のままです。</p>
      <Button type="submit" disabled={pending || !valid || n === current} className="rounded-full">
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        料金を変更する
      </Button>
    </form>
  );
}
