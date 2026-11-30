import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getEnv } from "@/server/env";

const TYPES = new Set<EmailOtpType>(["signup", "email", "recovery", "invite", "magiclink", "email_change"]);

/**
 * Token-hash confirmation endpoint (works across devices, unlike the PKCE code flow).
 * To use it, set the Supabase e-mail templates (Auth → Emails) to link to, for example:
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/mypage
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password
 */
export async function GET(request: NextRequest) {
  const env = getEnv();
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  if (env.demoMode) return NextResponse.redirect(new URL(next, env.appUrl));
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const isRecovery = type === "recovery";
  if (tokenHash && type && TYPES.has(type)) {
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(new URL(isRecovery ? "/reset-password" : next, env.appUrl));
  }
  return NextResponse.redirect(new URL(isRecovery ? "/forgot-password?error=link_expired" : "/login?error=link_expired", env.appUrl));
}

function safeNext(v: string | null): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return "/mypage";
  return v;
}
