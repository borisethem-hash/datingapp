import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/server/env";

/**
 * Supabase Auth redirect target (e-mail confirmation, Google OAuth, password recovery — PKCE flow).
 *
 * Failure modes handled explicitly:
 *  - Supabase sends ?error=…&error_code=otp_expired when a link is stale or already used.
 *  - exchangeCodeForSession fails when the link is opened in another browser/app than the one that
 *    started the flow (the PKCE verifier cookie is missing). For sign-up confirmation the address has
 *    already been verified by Supabase at that point, so the user is simply asked to log in.
 */
export async function GET(request: NextRequest) {
  const env = getEnv();
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  if (env.demoMode) return NextResponse.redirect(new URL(next, env.appUrl));

  const isRecovery = next.startsWith("/reset-password");
  const upstreamError = url.searchParams.get("error_code") ?? url.searchParams.get("error");
  if (upstreamError) {
    const reason = upstreamError === "otp_expired" ? "link_expired" : "auth_callback";
    return NextResponse.redirect(new URL(isRecovery ? `/forgot-password?error=${reason}` : `/login?error=${reason}`, env.appUrl));
  }

  const code = url.searchParams.get("code");
  if (code) {
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const verifierMissing = error.code === "bad_code_verifier" || /code verifier/i.test(error.message);
      if (isRecovery) return NextResponse.redirect(new URL(`/forgot-password?error=${verifierMissing ? "other_browser" : "link_expired"}`, env.appUrl));
      return NextResponse.redirect(new URL(verifierMissing ? "/login?confirmed=1" : "/login?error=link_expired", env.appUrl));
    }
  }
  return NextResponse.redirect(new URL(next, env.appUrl));
}

/** Only allow same-site relative paths to prevent open redirects. */
function safeNext(v: string | null): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return "/mypage";
  return v;
}
