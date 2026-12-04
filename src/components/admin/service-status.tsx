import { StatusPill } from "@/components/common/page";
import { AdminCard } from "./ui";
import type { ServiceState, ServiceStatus } from "@/server/env";

const STATE: Record<ServiceState, { label: string; tone: "success" | "warning" | "danger" | "default" }> = {
  ok: { label: "設定済み", tone: "success" },
  demo: { label: "デモ", tone: "default" },
  missing: { label: "未設定", tone: "danger" },
  blocked: { label: "停止中", tone: "warning" },
};

const ROWS: { key: keyof ServiceStatus; label: string; needed: string; required: boolean; help: string }[] = [
  { key: "database", label: "データベース", needed: "DATABASE_URL", required: true, help: "すべての機能" },
  { key: "auth", label: "会員認証（Supabase）", needed: "NEXT_PUBLIC_SUPABASE_URL ほか", required: true, help: "会員登録・ログイン・画像の保存" },
  { key: "voice", label: "音声通話（LiveKit）", needed: "LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET", required: true, help: "1対1の音声通話" },
  { key: "payments", label: "決済（Stripe）", needed: "STRIPE_SECRET_KEY ほか4項目", required: true, help: "カード決済・報酬の送金" },
  { key: "cron", label: "定期実行の認証", needed: "CRON_SECRET", required: false, help: "外部の定期実行サービスを使う場合のみ必要" },
  { key: "email", label: "メール送信（Resend）", needed: "RESEND_API_KEY / EMAIL_FROM", required: false, help: "お知らせメール" },
  { key: "push", label: "プッシュ通知", needed: "VAPID 鍵", required: false, help: "着信などのプッシュ通知" },
  { key: "monitoring", label: "エラー監視（Sentry）", needed: "SENTRY_DSN", required: false, help: "障害の検知" },
];

/** Which external services are connected. Only names of settings are shown, never their values. */
export function ServiceStatusCard({ status, className }: { status: ServiceStatus; className?: string }) {
  const missing = ROWS.filter((r) => r.required && (status[r.key] === "missing" || status[r.key] === "blocked"));
  // On a real database, "demo" payments can only mean PAYMENTS_MODE=mock.
  const mockPayments = status.database !== "demo" && status.payments === "demo";
  return (
    <AdminCard
      className={className}
      title="サービスの接続状況"
      description={
        missing.length === 0
          ? "必須のサービスはすべて設定されています。"
          : `${missing.map((m) => m.label).join("・")}が利用できないため、関連する機能（${missing.map((m) => m.help).join("・")}）は停止しています。`
      }
    >
      <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {ROWS.map((r) => {
          const mock = mockPayments && r.key === "payments";
          const s = mock ? { label: "テスト決済", tone: "warning" as const } : STATE[status[r.key]];
          const optional = !r.required && status[r.key] === "missing";
          return (
            <li key={r.key} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="block font-medium">{r.label}</span>
                <span className="block truncate text-xs text-muted-foreground" title={r.needed}>
                  {mock
                    ? "疑似決済（PAYMENTS_MODE=mock）。実際の請求・振込は行われません"
                    : status[r.key] === "ok" || status[r.key] === "demo" ? r.help : status[r.key] === "blocked" ? "PAYMENTS_LIVE_ENABLED が true ではありません" : r.needed}
                </span>
              </span>
              <StatusPill tone={optional ? "warning" : s.tone}>{optional ? "未設定（任意）" : s.label}</StatusPill>
            </li>
          );
        })}
      </ul>
    </AdminCard>
  );
}
