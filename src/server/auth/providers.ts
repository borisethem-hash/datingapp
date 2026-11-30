import "server-only";
import { getEnv } from "@/server/env";

export interface AuthProviders {
  /** Google OAuth is enabled in the Supabase project (Auth → Providers). */
  google: boolean;
  /** New e-mail sign-ups must confirm their address before the first login. */
  emailConfirmation: boolean;
}

const TTL_MS = 5 * 60_000;
const g = globalThis as unknown as { __talkroomAuthProviders?: { value: AuthProviders; at: number } };

/**
 * Reads the public GoTrue settings of the Supabase project so the UI only offers sign-in methods
 * that actually work (e.g. the Google button is hidden until the provider is configured).
 * Cached for 5 minutes; on network failure it falls back to "e-mail only".
 */
export async function getAuthProviders(): Promise<AuthProviders> {
  const env = getEnv();
  if (env.demoMode || !env.supabaseUrl || !env.supabaseAnonKey) return { google: false, emailConfirmation: false };
  const hit = g.__talkroomAuthProviders;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  try {
    const res = await fetch(`${env.supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: env.supabaseAnonKey },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { external?: Record<string, boolean>; mailer_autoconfirm?: boolean };
    const value: AuthProviders = { google: json.external?.google === true, emailConfirmation: json.mailer_autoconfirm !== true };
    g.__talkroomAuthProviders = { value, at: Date.now() };
    return value;
  } catch (e) {
    console.warn("[auth] could not read Supabase auth settings:", e instanceof Error ? e.message : "unknown");
    return hit?.value ?? { google: false, emailConfirmation: true };
  }
}
