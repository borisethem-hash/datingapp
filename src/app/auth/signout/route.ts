import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/server/env";

export async function POST(request: NextRequest) {
  const env = getEnv();
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(env.appUrl).origin && origin !== request.nextUrl.origin) {
    return new NextResponse(null, { status: 403 });
  }
  if (env.demoMode) {
    const { demoSignOut } = await import("@/server/auth/demo");
    await demoSignOut();
  } else {
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    await supabase.auth.signOut();
  }
  return NextResponse.redirect(new URL("/", env.appUrl), { status: 303 });
}
