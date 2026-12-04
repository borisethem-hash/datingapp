import "server-only";
import { getEnv, getServiceStatus } from "@/server/env";
import { publicSettings } from "@/domain/settings";
import { getSettings } from "@/server/services/settings";

/** Only public, non-secret values may be placed here: this object is serialised to every browser. */
export async function getClientConfig() {
  const env = getEnv();
  const settings = await getSettings();
  const status = getServiceStatus();
  return {
    demo: env.demoMode,
    appUrl: env.appUrl,
    supabaseUrl: env.demoMode ? null : (env.supabaseUrl ?? null),
    supabaseAnonKey: env.demoMode ? null : (env.supabaseAnonKey ?? null),
    livekitUrl: env.demoMode ? null : (env.livekitUrl ?? null),
    // Simulated payments (demo / PAYMENTS_MODE=mock): no card form, Stripe.js is never loaded.
    paymentsSimulated: env.demoMode || env.paymentsMock,
    stripePublishableKey: env.demoMode || env.paymentsMock ? null : (env.stripePublishableKey ?? null),
    vapidPublicKey: env.vapidPublicKey ?? null,
    paymentsReady: status.payments === "ok" || status.payments === "demo",
    voiceReady: status.voice === "ok" || status.voice === "demo",
    settings: publicSettings(settings),
  };
}

export type ClientConfig = Awaited<ReturnType<typeof getClientConfig>>;
