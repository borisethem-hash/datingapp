import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Runs before every page render:
 *  1. Generates a per-request nonce and a strict Content-Security-Policy.
 *  2. Refreshes the Supabase auth session cookie (production mode only).
 */
function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Reads a variable when the request is handled. A literal `process.env.NEXT_PUBLIC_*` is inlined at
 * build time, so keys added to .env.local after `next build` would never reach the CSP.
 */
function runtimeEnv(name: string): string | undefined {
  return process.env[name] || undefined;
}

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  const supabase = origin(runtimeEnv("NEXT_PUBLIC_SUPABASE_URL"));
  const supabaseWs = supabase ? supabase.replace(/^https:/, "wss:") : null;
  const livekit = runtimeEnv("NEXT_PUBLIC_LIVEKIT_URL") ?? runtimeEnv("LIVEKIT_URL") ?? null;
  const livekitHttp = livekit ? livekit.replace(/^wss:/, "https:").replace(/^ws:/, "http:") : null;
  const connect = ["'self'", "https://api.stripe.com", "https://*.stripe.com", "https://*.ingest.sentry.io", "https://*.ingest.us.sentry.io"];
  if (supabase) connect.push(supabase, supabaseWs!);
  // LiveKit Cloud moves the connection to a regional host (e.g. <project>.<region>.production.livekit.cloud).
  if (livekit) connect.push(livekit, livekitHttp!, livekit.replace(/^wss:\/\/[^.]+/, "wss://*"), livekitHttp!.replace(/^https:\/\/[^.]+/, "https://*"));
  const img = ["'self'", "data:", "blob:", "https://*.stripe.com"];
  if (supabase) img.push(supabase);
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://js.stripe.com${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes are used by React components (charts, positioning); scripts stay nonce-locked.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${img.join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    "frame-src https://js.stripe.com https://hooks.stripe.com https://*.stripe.com",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  const demo = process.env.DEMO_MODE === "true" || (process.env.DEMO_MODE !== "false" && !(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.DATABASE_URL));
  const pendingCookies: { name: string; value: string; options?: Record<string, unknown> }[] = [];

  if (!demo && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list) {
          for (const c of list) {
            request.cookies.set(c.name, c.value);
            pendingCookies.push(c);
          }
        },
      },
    });
    // Validates and, if needed, refreshes the access token.
    await supabase.auth.getUser();
  }

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  for (const c of pendingCookies) response.cookies.set(c.name, c.value, c.options);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|robots.txt|sitemap.xml|demo/creators/|demo/avatar-user.svg|icons/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
