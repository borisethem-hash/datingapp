"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check, Copy, KeyRound, Loader2, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormError } from "@/components/forms/field";
import { useAppConfig } from "@/components/providers/app-config";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "verify"; factorId: string; name: string | null }
  | { kind: "enroll-intro" }
  | { kind: "enroll-scan"; factorId: string; qr: string; secret: string }
  | { kind: "done" };

function mfaErrorMessage(e: { code?: string; message?: string } | null | undefined): string {
  switch (e?.code) {
    case "mfa_verification_failed":
    case "mfa_challenge_expired":
      return "確認コードが正しくないか、有効期限が切れています。アプリに表示されている最新のコードを入力してください";
    case "mfa_totp_enroll_not_enabled":
    case "mfa_totp_verify_not_enabled":
      return "Supabase で TOTP（認証アプリ）による多要素認証が無効になっています。Supabase ダッシュボードの Authentication → Multi-Factor で TOTP を有効にしてください";
    case "mfa_factor_name_conflict":
      return "同じ名前の認証アプリが既に登録されています。ページを再読み込みしてやり直してください";
    case "too_many_enrolled_mfa_factors":
      return "登録できる認証要素の上限に達しています。Supabase ダッシュボードで不要な要素を削除してください";
    case "session_not_found":
    case "session_expired":
      return "ログインの有効期限が切れました。再度ログインしてください";
    case "over_request_rate_limit":
      return "試行回数が多すぎます。しばらく待ってから再度お試しください";
    default:
      return "多要素認証の処理に失敗しました。時間をおいて再度お試しください";
  }
}

/** Browser-only Supabase client (createBrowserClient is a singleton in the browser; never built during SSR). */
function browserSupabase(url: string | null, key: string | null): SupabaseClient | null {
  if (typeof window === "undefined" || !url || !key) return null;
  return createBrowserClient(url, key);
}

export function MfaPanel({ next }: { next: string }) {
  const router = useRouter();
  const { supabaseUrl, supabaseAnonKey, settings } = useAppConfig();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string>();
  const [copied, setCopied] = useState(false);

  /** Reads the user's MFA factors with the browser session and decides which step to show. */
  const fetchState = useCallback(async (): Promise<State> => {
    const supabase = browserSupabase(supabaseUrl, supabaseAnonKey);
    if (!supabase) {
      return { kind: "error", message: "Supabase の接続設定（NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY）が見つかりません" };
    }
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error || !data) return { kind: "error", message: mfaErrorMessage(error) };
      const verified = data.totp.find((f) => f.status === "verified");
      return verified ? { kind: "verify", factorId: verified.id, name: verified.friendly_name ?? null } : { kind: "enroll-intro" };
    } catch {
      return { kind: "error", message: "認証サーバーに接続できませんでした。通信状況を確認してください" };
    }
  }, [supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    let cancelled = false;
    void fetchState().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchState]);

  const load = async () => {
    setState({ kind: "loading" });
    setFormError(undefined);
    setState(await fetchState());
  };

  const startEnroll = async () => {
    const supabase = browserSupabase(supabaseUrl, supabaseAnonKey);
    if (!supabase) return;
    setBusy(true);
    setFormError(undefined);
    try {
      // Remove abandoned, never-verified TOTP factors first (allowed at aal1), so re-enrolling works.
      const list = await supabase.auth.mfa.listFactors();
      for (const f of list.data?.all ?? []) {
        if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const stamp = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(new Date());
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `管理画面 ${stamp}`,
        issuer: settings.serviceName,
      });
      if (error || !data) {
        setFormError(mfaErrorMessage(error));
        return;
      }
      setCode("");
      setState({ kind: "enroll-scan", factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch {
      setFormError("認証サーバーに接続できませんでした。通信状況を確認してください");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (factorId: string) => {
    const supabase = browserSupabase(supabaseUrl, supabaseAnonKey);
    if (!supabase) return;
    const clean = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(clean)) {
      setFormError("認証アプリに表示されている6桁の数字を入力してください");
      return;
    }
    setBusy(true);
    setFormError(undefined);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean });
      if (error) {
        setFormError(mfaErrorMessage(error));
        setCode("");
        return;
      }
      setState({ kind: "done" });
      // The browser client has written the aal2 session cookie; re-render on the server with it.
      router.refresh();
      router.replace(next);
    } catch {
      setFormError("認証サーバーに接続できませんでした。通信状況を確認してください");
    } finally {
      setBusy(false);
    }
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable: the secret is still visible for manual copy */
    }
  };

  const codeField = (factorId: string, label: string) => (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void verify(factorId);
      }}
      noValidate
    >
      <Field id="mfa-code" label={label} hint="30秒ごとに変わる6桁の数字です">
        <Input
          id="mfa-code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, "").slice(0, 7))}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={7}
          placeholder="123456"
          className="h-12 text-center font-mono text-xl tracking-[0.4em]"
          autoFocus
          aria-describedby="mfa-code-hint"
        />
      </Field>
      <FormError message={formError} />
      <Button type="submit" size="lg" disabled={busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden />}
        確認する
      </Button>
    </form>
  );

  return (
    <div className="rounded-2xl border border-border/80 bg-white p-6 shadow-card">
      {state.kind === "loading" && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          認証情報を確認しています…
        </div>
      )}

      {state.kind === "error" && (
        <div className="grid gap-4">
          <FormError message={state.message} />
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw aria-hidden />
            再読み込み
          </Button>
        </div>
      )}

      {state.kind === "verify" && (
        <div className="grid gap-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-primary">
              <KeyRound className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="font-heading font-bold">確認コードを入力</h2>
              <p className="text-sm text-muted-foreground">
                登録済みの認証アプリ{state.name ? `（${state.name}）` : ""}に表示されているコードを入力してください。
              </p>
            </div>
          </div>
          {codeField(state.factorId, "確認コード")}
        </div>
      )}

      {state.kind === "enroll-intro" && (
        <div className="grid gap-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-primary">
              <Smartphone className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="font-heading font-bold">認証アプリを登録してください</h2>
              <p className="text-sm text-muted-foreground">
                管理画面の利用には多要素認証が必要です。Google Authenticator・Microsoft Authenticator・1Password などの認証アプリを用意してください。
              </p>
            </div>
          </div>
          <FormError message={formError} />
          <Button size="lg" onClick={() => void startEnroll()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            登録を開始する
          </Button>
        </div>
      )}

      {state.kind === "enroll-scan" && (
        <div className="grid gap-5">
          <ol className="grid gap-1 text-sm">
            <li>
              <span className="font-bold">1.</span> 認証アプリで下のQRコードを読み取ります
            </li>
            <li>
              <span className="font-bold">2.</span> アプリに表示された6桁のコードを入力します
            </li>
          </ol>
          <div className="grid place-items-center rounded-xl bg-secondary p-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- QR code is an inline SVG data URL from Supabase */}
            <img src={state.qr} alt="認証アプリ登録用のQRコード" width={192} height={192} className="size-48 rounded-lg bg-white p-2" />
          </div>
          <div className="grid gap-1.5">
            <p className="text-xs text-muted-foreground">QRコードを読み取れない場合は、次のキーを手動で入力してください</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 rounded-lg border border-border bg-secondary px-3 py-2 font-mono text-sm break-all">{state.secret}</code>
              <Button type="button" variant="outline" size="icon" onClick={() => void copySecret(state.secret)} aria-label="キーをコピー">
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              </Button>
            </div>
          </div>
          {codeField(state.factorId, "確認コード")}
        </div>
      )}

      {state.kind === "done" && (
        <div className="flex flex-col items-center gap-2 py-8 text-center" role="status">
          <ShieldCheck className="size-10 text-success" aria-hidden />
          <p className="font-bold">認証が完了しました</p>
          <p className="text-sm text-muted-foreground">管理画面へ移動しています…</p>
        </div>
      )}
    </div>
  );
}
