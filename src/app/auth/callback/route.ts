import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/server/env";

/** Supabase Auth redirect target (e-mail confirmation, Google OAuth, password recovery). */
export async function GET(request: NextRequest) {
  const env = getEnv();
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  if (env.demoMode) return NextResponse.redirect(new URL(next, env.appUrl));
  const code = url.searchParams.get("code");
  if (code) {
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/login?error=auth_callback", env.appUrl));
  }
  return NextResponse.redirect(new URL(next, env.appUrl));
}

/** Only allow same-site relative paths to prevent open redirects. */
function safeNext(v: string | null): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return "/mypage";
  return v;
}
