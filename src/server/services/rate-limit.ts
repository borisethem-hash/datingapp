import "server-only";
import { getDb, one } from "@/server/db";
import { Errors } from "@/server/errors";

/**
 * Fixed-window rate limiter stored in Postgres so it holds across serverless instances.
 * Throws AppError(429) when exceeded.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const db = await getDb();
  const windowStart = new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000);
  const row = await one<{ count: number }>(
    db,
    `insert into public.rate_limits (key, window_start, count) values ($1, $2::timestamptz, 1)
     on conflict (key, window_start) do update set count = public.rate_limits.count + 1
     returning count`,
    [key, windowStart.toISOString()],
  );
  if (row.count > limit) throw Errors.rateLimited();
}

export async function purgeOldRateLimits(): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ key: string }>(
    "delete from public.rate_limits where window_start < now() - interval '1 day' returning key",
  );
  return rows.length;
}
