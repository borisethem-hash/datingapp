"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, FlaskConical, Loader2, Phone, PhoneOff, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/common/user-avatar";
import { MicCheck, type MicState } from "./mic-check";
import { StripePayment, handleNextAction } from "./stripe-payment";
import { readAttribution } from "@/components/creators/profile-tracker";
import { useAppConfig } from "@/components/providers/app-config";
import { api, errorMessage } from "@/lib/api-client";
import { perMinute, yen } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  creator: { id: string; slug: string; displayName: string; imageUrl: string | null; isDemo: boolean };
  price: number;
  options: number[];
  reservationId: string | null;
  ringTimeoutSeconds: number;
  limitWarningSeconds: number;
  resumeSessionId: string | null;
}

type Step = "confirm" | "pay" | "waiting" | "ended";
interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
}
interface StatusView {
  status: string;
  statusLabel: string;
  ringExpiresAt: string | null;
  endReason: string | null;
}

const END_MESSAGES: Record<string, string> = {
  missed: "出品者が応答しませんでした。",
  rejected: "出品者が現在応答できませんでした。",
  cancelled: "通話の申し込みをキャンセルしました。",
  failed: "通話を開始できませんでした。",
};

export function CheckoutClient(p: Props) {
  const router = useRouter();
  const config = useAppConfig();
  const [step, setStep] = useState<Step>(p.resumeSessionId ? "waiting" : "confirm");
  const [minutes, setMinutes] = useState<number>(p.options.includes(30) ? 30 : (p.options[p.options.length - 1] ?? 0));
  const [mic, setMic] = useState<MicState>("unknown");
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [cardChoice, setCardChoice] = useState<string>("new");
  const [saveCard, setSaveCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [session, setSession] = useState<{ id: string; clientSecret: string | null; amount: number; provider: "stripe" | "demo" } | null>(
    p.resumeSessionId ? { id: p.resumeSessionId, clientSecret: null, amount: p.price * minutes, provider: config.paymentsSimulated ? "demo" : "stripe" } : null,
  );
  const [status, setStatus] = useState<StatusView | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const amount = p.price * minutes;

  useEffect(() => {
    if (config.paymentsSimulated || !config.stripePublishableKey) return;
    api<{ cards: SavedCard[] }>("/api/payments/cards")
      .then((r) => {
        setCards(r.cards);
        if (r.cards[0]) setCardChoice(r.cards[0].id);
      })
      .catch(() => undefined);
  }, [config.paymentsSimulated, config.stripePublishableKey]);

  // Returning from a 3-D Secure redirect: confirm the authorisation on the server.
  useEffect(() => {
    if (!p.resumeSessionId) return;
    api("/api/payments/authorize", { body: { sessionId: p.resumeSessionId } }).catch(() => undefined);
  }, [p.resumeSessionId]);

  const poll = useCallback(async () => {
    if (!session) return;
    try {
      const v = await api<StatusView>(`/api/calls/status?sessionId=${session.id}`);
      setStatus(v);
      if (["accepted", "connecting", "active", "reconnecting"].includes(v.status)) router.push(`/call/${session.id}`);
      else if (["missed", "rejected", "cancelled", "failed", "completed"].includes(v.status)) setStep("ended");
    } catch {
      // keep polling
    }
  }, [session, router]);

  useEffect(() => {
    if (step !== "waiting") return;
    const first = setTimeout(() => void poll(), 0);
    const t = setInterval(() => void poll(), 1500);
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      clearInterval(tick);
    };
  }, [step, poll]);

  async function start() {
    setError(undefined);
    if (mic !== "granted") {
      setError("先にマイクの確認を行ってください");
      return;
    }
    setBusy(true);
    try {
      const attribution = readAttribution() ?? undefined;
      const saved = !config.paymentsSimulated && cardChoice !== "new" ? cardChoice : null;
      const res = await api<{ sessionId: string; status: string; amount: number; clientSecret: string | null; provider: "stripe" | "demo"; message?: string }>("/api/calls/request", {
        body: { creatorId: p.creator.id, maxMinutes: minutes, reservationId: p.reservationId, savedCardId: saved, saveCard: !saved && saveCard, attribution },
      });
      setSession({ id: res.sessionId, clientSecret: res.clientSecret, amount: res.amount, provider: res.provider });
      if (res.status === "ringing") {
        setStep("waiting");
      } else if (res.message) {
        // Saved card declined: the same authorisation can be paid with another card right away.
        setError(res.message);
        setStep("pay");
      } else if (saved && res.clientSecret && config.stripePublishableKey) {
        // Saved card requiring 3-D Secure.
        const err = await handleNextAction(config.stripePublishableKey, res.clientSecret);
        if (err) {
          setError(`${err} 別のカードでお試しください`);
          setStep("pay");
        } else await confirmOnServer(res.sessionId);
      } else {
        setStep("pay");
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmOnServer(sessionId: string, demoOutcome?: "approve" | "decline") {
    const r = await api<{ status: string; message?: string }>("/api/payments/authorize", { body: { sessionId, demoOutcome } });
    if (r.status === "ringing") setStep("waiting");
    else if (r.message) setError(r.message);
    else if (r.status === "requested") setError("カードの承認が完了していません。もう一度お試しください");
    else setStep("ended");
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!session) return;
    try {
      await api("/api/calls/cancel", { body: { sessionId: session.id } });
      toast("通話の申し込みをキャンセルしました");
      setStep("ended");
      setStatus({ status: "cancelled", statusLabel: "キャンセル", ringExpiresAt: null, endReason: "cancelled" });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const header = (
    <div className="flex items-center gap-3 rounded-lg border bg-white p-3">
      <UserAvatar name={p.creator.displayName} src={p.creator.imageUrl} className="size-14 rounded-lg text-xl" />
      <div className="min-w-0">
        <p className="truncate font-bold">{p.creator.displayName} さん</p>
        <p className="text-sm font-bold text-primary tabular">{perMinute(p.price)}</p>
      </div>
    </div>
  );

  if (step === "waiting" || step === "ended") {
    const remaining = status?.ringExpiresAt ? Math.max(0, Math.ceil((new Date(status.ringExpiresAt).getTime() - now) / 1000)) : null;
    const ended = step === "ended";
    return (
      <div className="grid gap-4">
        {header}
        <div className="rounded-lg border bg-white p-6 text-center" aria-live="polite">
          {ended ? (
            <>
              <PhoneOff className="mx-auto size-10 text-muted-foreground" aria-hidden />
              <p className="mt-3 font-bold">{END_MESSAGES[status?.status ?? "failed"] ?? "通話は終了しました。"}</p>
              <p className="mt-1 text-sm text-muted-foreground">カードの支払承認は解放され、料金は発生しません。</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button asChild variant="outline">
                  <Link href={`/creators/${p.creator.slug}`}>プロフィールに戻る</Link>
                </Button>
                <Button asChild>
                  <Link href="/creators?online=1">オンラインの出品者を探す</Link>
                </Button>
              </div>
            </>
          ) : (
            <>
              <span className="relative mx-auto grid size-16 place-items-center rounded-full bg-brand-soft">
                <Phone className="size-7 text-primary motion-safe:animate-pulse" aria-hidden />
              </span>
              <p className="mt-4 font-bold">{status?.status === "requested" ? "支払い承認を確認しています…" : "出品者を呼び出しています…"}</p>
              {remaining !== null && <p className="mt-1 text-sm text-muted-foreground tabular">応答期限まで あと{remaining}秒</p>}
              <p className="mt-3 text-xs text-muted-foreground">出品者が応答すると自動で通話画面に移動します。この画面を閉じないでください。</p>
              <Button variant="ghost" className="mt-4" onClick={cancel}>
                申し込みをキャンセル
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  if (step === "pay" && session) {
    return (
      <div className="grid gap-4">
        {header}
        <div className="rounded-lg border bg-white p-4">
          <p className="text-sm">
            最大{minutes}分・支払承認額 <strong className="tabular">{yen(session.amount)}</strong>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">これは上限額の「仮押さえ」です。通話終了後、実際の通話分のみ確定し、残りは解放されます。</p>
        </div>
        {error && (
          <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        {session.provider === "demo" ? (
          <div className="rounded-lg border border-highlight/60 bg-highlight-soft p-4">
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <FlaskConical className="size-4" aria-hidden />
              {config.demo ? "デモ決済（疑似処理）" : "テスト決済（疑似処理）"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {config.demo ? "デモモード" : "開発中のテスト決済"}のためカード情報の入力は不要です。実際の請求は発生しません。
            </p>
            <div className="mt-3 grid gap-2">
              <Button size="lg" disabled={busy} onClick={() => run(() => confirmOnServer(session.id, "approve"))}>
                <CreditCard aria-hidden />
                {yen(session.amount)}の支払いを承認する（{config.demo ? "デモ" : "テスト"}）
              </Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => confirmOnServer(session.id, "decline"))}>
                カード拒否をシミュレートする
              </Button>
            </div>
          </div>
        ) : config.stripePublishableKey && session.clientSecret ? (
          <StripePayment
            publishableKey={config.stripePublishableKey}
            clientSecret={session.clientSecret}
            amount={session.amount}
            returnUrl={`${config.appUrl}/checkout/${p.creator.id}?session=${session.id}`}
            onConfirmed={() => run(() => confirmOnServer(session.id))}
            onError={setError}
          />
        ) : (
          <p className="text-sm text-destructive">決済サービスが設定されていません。</p>
        )}
        <Button variant="ghost" onClick={cancel}>
          キャンセルして戻る
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {header}
      <fieldset className="rounded-lg border bg-white p-4">
        <legend className="px-1 text-sm font-bold">最大通話時間</legend>
        <p className="mb-3 text-xs text-muted-foreground">選んだ時間に達すると通話は自動で終了します。終了の{Math.max(1, Math.round(p.limitWarningSeconds / 60))}分前にお知らせします。</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {p.options.map((m) => (
            <label key={m} className={cn("cursor-pointer rounded-lg border p-3 text-center", minutes === m ? "border-primary bg-accent ring-1 ring-primary" : "hover:bg-muted")}>
              <input type="radio" name="max-minutes" value={m} checked={minutes === m} onChange={() => setMinutes(m)} className="sr-only" />
              <span className="block font-bold">最大{m}分</span>
              <span className="block text-xs text-muted-foreground tabular">上限 {yen(p.price * m)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="rounded-lg bg-secondary p-4 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">1分あたり</dt>
          <dd className="text-right tabular">{yen(p.price)}</dd>
          <dt className="text-muted-foreground">最大通話時間</dt>
          <dd className="text-right tabular">{minutes}分</dd>
          <dt className="font-bold">最大支払額（税込）</dt>
          <dd className="text-right text-lg font-bold text-primary tabular">{yen(amount)}</dd>
        </dl>
        <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
          <li>課金は双方の音声がつながってから。呼び出し中や接続待ちは無料です。</li>
          <li>通話全体の秒数を1分単位で切り上げ（例：10分25秒 → 11分 = {yen(p.price * 11)}）。</li>
          <li>先に最大支払額の支払承認（仮押さえ）を行い、通話後に実際の金額だけを確定します。</li>
          <li>出品者が応答しなかった場合は請求されません。</li>
        </ul>
      </div>

      <MicCheck state={mic} onChange={setMic} />

      {!config.paymentsSimulated && cards.length > 0 && (
        <fieldset className="rounded-lg border bg-white p-4">
          <legend className="px-1 text-sm font-bold">お支払い方法</legend>
          <div className="grid gap-2">
            {cards.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="radio" name="card" checked={cardChoice === c.id} onChange={() => setCardChoice(c.id)} className="accent-[var(--primary)]" />
                <CreditCard className="size-4" aria-hidden />
                {c.brand.toUpperCase()} •••• {c.last4}（{String(c.expMonth).padStart(2, "0")}/{String(c.expYear).slice(-2)}）
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="card" checked={cardChoice === "new"} onChange={() => setCardChoice("new")} className="accent-[var(--primary)]" />
              別のカードを使う
            </label>
          </div>
        </fieldset>
      )}

      {!config.paymentsSimulated && cardChoice === "new" && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={saveCard} onChange={(e) => setSaveCard(e.target.checked)} className="mt-1 size-4 accent-[var(--primary)]" />
          <span>
            次回のためにカードを保存する
            <span className="block text-xs text-muted-foreground">カード情報は Stripe に保存されます。「お支払い・領収書」からいつでも削除できます。</span>
          </span>
        </label>
      )}

      {config.paymentsSimulated && !config.demo && (
        <div className="rounded-lg border border-highlight/60 bg-highlight-soft p-4">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <FlaskConical className="size-4" aria-hidden />
            テスト決済（開発中）
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            カード情報の入力は不要です。下のボタンを押すと支払いが完了したものとして、すぐに出品者を呼び出します。実際の請求は発生しません。
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button size="lg" onClick={start} disabled={busy || p.options.length === 0}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
        支払いを承認して呼び出す
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        お申し込みにより
        <Link href="/terms" className="underline">
          利用規約
        </Link>
        ・
        <Link href="/refund-policy" className="underline">
          キャンセル・返金ポリシー
        </Link>
        に同意したものとみなします。
      </p>
    </div>
  );
}
