/**
 * Browser error monitoring. Active only when NEXT_PUBLIC_SENTRY_DSN is set at build time (it is inlined
 * into the bundle); otherwise the Sentry SDK is never downloaded.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  import("@sentry/nextjs")
    .then((Sentry) =>
      Sentry.init({
        dsn,
        environment: process.env.NODE_ENV,
        tracesSampleRate: 0,
      }),
    )
    .catch(() => {
      // Monitoring must never break the page.
    });
}
