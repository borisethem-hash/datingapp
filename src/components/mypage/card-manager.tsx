"use client";

import { useCallback, useEffect, useState } from "react";
import { CreditCard, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StripeCardSetup } from "@/components/checkout/stripe-payment";
import { useAppConfig } from "@/components/providers/app-config";
import { api, errorMessage } from "@/lib/api-client";

interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
}

/** Saved cards live at the payment provider; this only lists, adds and removes them. */
export function CardManager() {
  const config = useAppConfig();
  const [cards, setCards] = useState<SavedCard[] | null>(null);
  const [setup, setSetup] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const enabled = config.paymentsReady;

  const load = useCallback(async () => {
    try {
      const res = await api<{ cards: SavedCard[] }>("/api/payments/cards");
      setCards(res.cards);
    } catch (e) {
      setError(errorMessage(e));
      setCards([]);
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let ignore = false;
    api<{ cards: SavedCard[] }>("/api/payments/cards")
      .then((res) => {
        if (!ignore) setCards(res.cards);
      })
      .catch((e) => {
        if (ignore) return;
        setError(errorMessage(e));
        setCards([]);
      });
    return () => {
      ignore = true;
    };
  }, [enabled]);

  if (!enabled) {
    return <p className="rounded-xl bg-secondary p-4 text-sm text-muted-foreground">決済サービスが未設定のため、現在カードを登録できません。</p>;
  }

  async function startSetup() {
    setBusy("add");
    setError(undefined);
    try {
      const res = await api<{ clientSecret: string | null }>("/api/payments/cards", { method: "POST" });
      if (!res.clientSecret) throw new Error("カードの登録を開始できませんでした");
      setSetup(res.clientSecret);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove(card: SavedCard) {
    if (!window.confirm(`${card.brand.toUpperCase()} •••• ${card.last4} を削除しますか？`)) return;
    setBusy(card.id);
    try {
      await api("/api/payments/cards", { method: "DELETE", body: { paymentMethodId: card.id } });
      toast.success("カードを削除しました");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-3">
      {cards === null ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          読み込んでいます…
        </p>
      ) : cards.length === 0 ? (
        <p className="rounded-xl bg-secondary p-4 text-sm text-muted-foreground">登録済みのカードはありません。</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border">
          {cards.map((c) => (
            <li key={c.id} className="flex items-center gap-3 p-3 text-sm">
              <CreditCard className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="font-medium">
                  {c.brand.toUpperCase()} •••• {c.last4}
                </span>
                <span className="ml-2 text-xs text-muted-foreground tabular">
                  有効期限 {String(c.expMonth).padStart(2, "0")}/{String(c.expYear).slice(-2)}
                </span>
              </span>
              {!config.paymentsSimulated && (
                <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void remove(c)} aria-label={`末尾${c.last4}のカードを削除`}>
                  {busy === c.id ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
                  削除
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {config.paymentsSimulated ? (
        <p className="text-xs text-muted-foreground">
          {config.demo ? "デモモード" : "テスト決済（開発中）"}ではカードの登録・削除はできません。カード情報の入力なしで通話を申し込めます。
        </p>
      ) : setup && config.stripePublishableKey ? (
        <div className="rounded-xl border p-4">
          <StripeCardSetup
            publishableKey={config.stripePublishableKey}
            clientSecret={setup}
            returnUrl={`${config.appUrl}/mypage/payments`}
            onSaved={() => {
              setSetup(null);
              toast.success("カードを登録しました");
              void load();
            }}
            onCancel={() => setSetup(null)}
            onError={setError}
          />
        </div>
      ) : (
        <div>
          <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={busy !== null} onClick={() => void startSetup()}>
            {busy === "add" ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
            カードを追加する
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">カード情報は Stripe が安全に管理し、当サービスには保存されません。</p>
    </div>
  );
}
