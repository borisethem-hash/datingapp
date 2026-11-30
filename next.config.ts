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
  poweredByHeader: false,
  reactStrictMode: true,
  // "postgres" must stay external: bundled by Turbopack, postgres.js v4 stops resolving query results
  // (requests hang until the DB statement timeout). Loading it natively from node_modules fixes that.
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
