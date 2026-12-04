import "server-only";

/**
 * Centralised, typed access to environment variables.
 * Secrets are only readable from server code (this module imports "server-only").
 */

function read(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export type ServiceState = "ok" | "demo" | "missing" | "blocked";

export interface AppEnv {
  appUrl: string;
  appName: string;
  demoMode: boolean;
  /**
   * true: sign-up sends Supabase's confirmation e-mail and the account works only after the link is opened.
   * false (default, test phase): accounts are created already confirmed, no e-mail is sent, and the
   * new member is sent straight to the login page.
   */
  requireEmailConfirmation: boolean;
  nodeEnv: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseServiceRoleKey?: string;
  databaseUrl?: string;
  stripePublishableKey?: string;
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  stripeConnectWebhookSecret?: string;
  paymentsLiveEnabled: boolean;
  /**
   * PAYMENTS_MODE=mock (development without Stripe): payments are simulated on the real database. The pay
   * button settles at once, no card is entered and no money moves; rows are recorded with mode 'demo'.
   */
  paymentsMock: boolean;
  livekitUrl?: string;
  livekitApiKey?: string;
  livekitApiSecret?: string;
  resendApiKey?: string;
  emailFrom?: string;
  cronSecret?: string;
  sentryDsn?: string;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject?: string;
  demoDbPath?: string;
}

let cached: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cached) return cached;
  const supabaseUrl = read("NEXT_PUBLIC_SUPABASE_URL");
  const databaseUrl = read("DATABASE_URL");
  const demoFlag = read("DEMO_MODE");
  // DEMO_MODE=true forces demo. DEMO_MODE=false forces production wiring (and configuration errors if
  // something is missing). When unset, demo mode is used only if no database is configured at all.
  const demoMode = demoFlag === "true" ? true : demoFlag === "false" ? false : !(supabaseUrl && databaseUrl);

  cached = {
    appUrl: (read("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000").replace(/\/$/, ""),
    appName: read("NEXT_PUBLIC_APP_NAME") ?? "TalkRoom",
    demoMode,
    requireEmailConfirmation: read("AUTH_REQUIRE_EMAIL_CONFIRMATION") === "true",
    nodeEnv: process.env.NODE_ENV ?? "development",
    supabaseUrl,
    supabaseAnonKey: read("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    supabaseServiceRoleKey: read("SUPABASE_SERVICE_ROLE_KEY"),
    databaseUrl,
    stripePublishableKey: read("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"),
    stripeSecretKey: read("STRIPE_SECRET_KEY"),
    stripeWebhookSecret: read("STRIPE_WEBHOOK_SECRET"),
    stripeConnectWebhookSecret: read("STRIPE_CONNECT_WEBHOOK_SECRET"),
    paymentsLiveEnabled: read("PAYMENTS_LIVE_ENABLED") === "true",
    paymentsMock: read("PAYMENTS_MODE") === "mock",
    // LIVEKIT_URL is the name LiveKit Cloud's dashboard uses. The URL reaches browsers through the
    // server-rendered client config, so no NEXT_PUBLIC_ prefix (and no rebuild) is needed.
    livekitUrl: read("NEXT_PUBLIC_LIVEKIT_URL") ?? read("LIVEKIT_URL"),
    livekitApiKey: read("LIVEKIT_API_KEY"),
    livekitApiSecret: read("LIVEKIT_API_SECRET"),
    resendApiKey: read("RESEND_API_KEY"),
    emailFrom: read("EMAIL_FROM"),
    cronSecret: read("CRON_SECRET"),
    sentryDsn: read("SENTRY_DSN"),
    vapidPublicKey: read("NEXT_PUBLIC_VAPID_PUBLIC_KEY"),
    vapidPrivateKey: read("VAPID_PRIVATE_KEY"),
    vapidSubject: read("VAPID_SUBJECT"),
    demoDbPath: read("DEMO_DB_PATH"),
  };
  return cached;
}

/** Test helper: forget the cached environment so process.env changes take effect. */
export function resetEnvCache(): void {
  cached = null;
}

export function isDemoMode(): boolean {
  return getEnv().demoMode;
}

/** No real payment processor: demo mode, or PAYMENTS_MODE=mock on a real deployment. */
export function paymentsSimulated(): boolean {
  const e = getEnv();
  return e.demoMode || e.paymentsMock;
}

export interface ServiceStatus {
  database: ServiceState;
  auth: ServiceState;
  payments: ServiceState;
  voice: ServiceState;
  email: ServiceState;
  push: ServiceState;
  cron: ServiceState;
  monitoring: ServiceState;
}

export function getServiceStatus(): ServiceStatus {
  const e = getEnv();
  if (e.demoMode) {
    return {
      database: "demo",
      auth: "demo",
      payments: "demo",
      voice: "demo",
      email: "demo",
      push: e.vapidPublicKey && e.vapidPrivateKey ? "ok" : "missing",
      cron: e.cronSecret ? "ok" : "demo",
      monitoring: e.sentryDsn ? "ok" : "missing",
    };
  }
  return {
    database: e.databaseUrl ? "ok" : "missing",
    auth: e.supabaseUrl && e.supabaseAnonKey && e.supabaseServiceRoleKey ? "ok" : "missing",
    payments: paymentState(e),
    voice: e.livekitUrl && e.livekitApiKey && e.livekitApiSecret ? "ok" : "missing",
    email: e.resendApiKey && e.emailFrom ? "ok" : "missing",
    push: e.vapidPublicKey && e.vapidPrivateKey ? "ok" : "missing",
    cron: e.cronSecret ? "ok" : "missing",
    monitoring: e.sentryDsn ? "ok" : "missing",
  };
}

function paymentState(e: AppEnv): ServiceState {
  if (e.paymentsMock) return "demo";
  // The Connect secret is required too: payout.paid / payout.failed arrive only on the connected-account
  // endpoint, so without it payouts would stay "processing" forever. (`stripe listen` uses one secret
  // for both; set the same value twice.)
  if (!e.stripeSecretKey || !e.stripePublishableKey || !e.stripeWebhookSecret || !e.stripeConnectWebhookSecret) return "missing";
  const live = e.stripeSecretKey.startsWith("sk_live_") || e.stripeSecretKey.startsWith("rk_live_");
  // Live keys are refused unless PAYMENTS_LIVE_ENABLED=true has been set deliberately
  // (only after Stripe has reviewed and approved this business).
  if (live && !e.paymentsLiveEnabled) return "blocked";
  return "ok";
}

export function stripeMode(): "test" | "live" {
  const key = getEnv().stripeSecretKey ?? "";
  return key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test";
}

export class ConfigError extends Error {
  constructor(public readonly service: keyof ServiceStatus, message: string) {
    super(message);
    this.name = "ConfigError";
  }
}
