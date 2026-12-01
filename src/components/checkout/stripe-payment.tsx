"use client";

import { useMemo, useState } from "react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { yen } from "@/lib/format";

let stripePromise: Promise<Stripe | null> | null = null;
export function getStripe(pk: string) {
  stripePromise ??= loadStripe(pk, { locale: "ja" });
  return stripePromise;
}

function Inner({ amount, returnUrl, onConfirmed, onError }: { amount: number; returnUrl: string; onConfirmed: () => void; onError: (m: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    const { error } = await stripe.confirmPayment({ elements, redirect: "if_required", confirmParams: { return_url: returnUrl } });
    setBusy(false);
    if (error) {
      onError(error.message ?? "カードの承認に失敗しました");
      return;
    }
    onConfirmed();
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <PaymentElement options={{ layout: "tabs", wallets: { applePay: "never", googlePay: "never" } }} />
      <Button type="submit" size="lg" disabled={!stripe || busy}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Lock aria-hidden />}
        {yen(amount)}の支払いを承認する
      </Button>
      <p className="text-center text-xs text-muted-foreground">カード情報はStripeが安全に処理し、当サービスには保存されません。</p>
    </form>
  );
}

/** Stripe Payment Element (3-D Secure handled by Stripe.js). Only authorises; capture happens after the call. */
export function StripePayment(props: { publishableKey: string; clientSecret: string; amount: number; returnUrl: string; onConfirmed: () => void; onError: (m: string) => void }) {
  const stripe = useMemo(() => getStripe(props.publishableKey), [props.publishableKey]);
  return (
    <Elements
      stripe={stripe}
      options={{
        clientSecret: props.clientSecret,
        locale: "ja",
        appearance: { theme: "stripe", variables: { colorPrimary: "#117e71", borderRadius: "8px", fontFamily: "Noto Sans JP, sans-serif" } },
      }}
    >
      <Inner amount={props.amount} returnUrl={props.returnUrl} onConfirmed={props.onConfirmed} onError={props.onError} />
    </Elements>
  );
}

function SetupInner({ returnUrl, onSaved, onCancel, onError }: { returnUrl: string; onSaved: () => void; onCancel: () => void; onError: (m: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    const { error } = await stripe.confirmSetup({ elements, redirect: "if_required", confirmParams: { return_url: returnUrl } });
    setBusy(false);
    if (error) onError(error.message ?? "カードを登録できませんでした");
    else onSaved();
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <PaymentElement options={{ layout: "tabs", wallets: { applePay: "never", googlePay: "never" } }} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          キャンセル
        </Button>
        <Button type="submit" disabled={!stripe || busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Lock aria-hidden />}
          カードを登録する
        </Button>
      </div>
    </form>
  );
}

/** Adds a card to the customer without charging it (SetupIntent). */
export function StripeCardSetup(props: { publishableKey: string; clientSecret: string; returnUrl: string; onSaved: () => void; onCancel: () => void; onError: (m: string) => void }) {
  const stripe = useMemo(() => getStripe(props.publishableKey), [props.publishableKey]);
  return (
    <Elements stripe={stripe} options={{ clientSecret: props.clientSecret, locale: "ja", appearance: { theme: "stripe", variables: { borderRadius: "8px", fontFamily: "Noto Sans JP, sans-serif" } } }}>
      <SetupInner returnUrl={props.returnUrl} onSaved={props.onSaved} onCancel={props.onCancel} onError={props.onError} />
    </Elements>
  );
}

/** Saved card that needs 3-D Secure: let Stripe.js run the authentication step. */
export async function handleNextAction(publishableKey: string, clientSecret: string): Promise<string | null> {
  const stripe = await getStripe(publishableKey);
  if (!stripe) return "決済の読み込みに失敗しました";
  const { error } = await stripe.handleNextAction({ clientSecret });
  return error ? (error.message ?? "認証に失敗しました") : null;
}
