import type { NextConfig } from "next";

/**
 * cacheComponents / partialPrefetching are intentionally disabled.
 * Almost every screen in TalkRoom depends on the request session (cookies) and
 * live database state (presence, call status, balances). The classic dynamic
 * rendering model keeps that predictable. See ARCHITECTURE.md "Rendering model".
 */
const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
      : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  cacheComponents: false,
  // A verification build can go to another folder (TALKROOM_BUILD_DIR=.next-verify, git-ignored) so that a
  // running `next start` keeps its files. Unset everywhere else, including Vercel.
  distDir: process.env.TALKROOM_BUILD_DIR || ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  // Database drivers are loaded natively from node_modules rather than bundled.
  serverExternalPackages: ["@electric-sql/pglite", "postgres", "sharp", "web-push"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
    localPatterns: [{ pathname: "/demo/**" }, { pathname: "/api/media/**" }, { pathname: "/icons/**" }],
  },
  async headers() {
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      // Microphone is needed for calls on our own origin only. Camera is never used (no video in MVP).
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(self \"https://js.stripe.com\")" },
    ];
    return [
      { source: "/:path*", headers: security },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
