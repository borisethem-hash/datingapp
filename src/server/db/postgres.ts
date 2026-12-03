import postgres from "postgres";
import type { Db, Queryable, SqlParam } from "./types";

/**
 * Type overrides for postgres.js.
 *
 * json / jsonb: by convention (see types.ts) the services pass JSON that is ALREADY serialised.
 * postgres.js would JSON.stringify that string again and store a jsonb *string* ("{\"a\":1}") instead of
 * an object: settings, notification preferences and webhook payloads would silently be unusable.
 */
export const PG_TYPES = {
  // int8 and numeric -> number (all money columns are int4; aggregates may be int8/numeric)
  int8: { to: 20, from: [20], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
  numeric: { to: 1700, from: [1700], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
  date: { to: 1082, from: [1082], serialize: (v: string) => v, parse: (v: string) => v },
  json: {
    to: 114,
    from: [114, 3802],
    serialize: (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v)),
    parse: (v: string) => JSON.parse(v) as unknown,
  },
};

/**
 * Production driver: postgres.js connected to Supabase Postgres (use the transaction pooler URL,
 * port 6543, on serverless platforms). Prepared statements are disabled (`prepare: false`), which is
 * what the Supabase transaction pooler requires.
 *
 * postgres.js is pinned to 3.4.x on purpose: the 4.x pool (4.1.1 and 4.2.0) deadlocks when more queries
 * than `max` arrive on a cold pool — e.g. the parallel queries of the first page render — leaving every
 * later request in the process hanging. Re-test with a cold burst before upgrading.
 */
const SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

export class DatabaseTimeoutError extends Error {
  constructor(ms: number) {
    super(`database did not answer within ${ms} ms`);
    this.name = "DatabaseTimeoutError";
  }
}

export interface PostgresDbOptions {
  /**
   * Fail a query that gets no answer for this long and replace the connection pool (0 = never).
   * Default: 20 s on serverless hosts, off elsewhere. Override with DATABASE_QUERY_TIMEOUT_MS.
   */
  queryTimeoutMs?: number;
}

export function createPostgresDb(url: string, options: PostgresDbOptions = {}): Db {
  const envTimeout = Number(process.env.DATABASE_QUERY_TIMEOUT_MS);
  const timeoutMs = options.queryTimeoutMs ?? (Number.isFinite(envTimeout) && process.env.DATABASE_QUERY_TIMEOUT_MS ? envTimeout : SERVERLESS ? 20_000 : 0);

  const open = () =>
    postgres(url, {
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      // Serverless instances are frozen between requests; short-lived connections are less likely to be
      // silently dropped by the network while frozen.
      idle_timeout: SERVERLESS ? 5 : 20,
      max_lifetime: SERVERLESS ? 300 : null,
      connect_timeout: 10,
      prepare: false,
      types: PG_TYPES,
      connection: { application_name: "talkroom", TimeZone: "UTC" },
    });
  let sql = open();

  /**
   * A query that never answers is almost always a connection that died while the instance was frozen:
   * without this guard the request hangs until TCP gives up minutes later, and so does every request
   * that is handed the same connection. Fail fast and give the next request a fresh pool.
   */
  function guard<T>(pool: postgres.Sql<never>, work: Promise<T>, ms: number): Promise<T> {
    if (!ms) return work;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        if (sql === (pool as unknown)) {
          sql = open();
          void pool.end({ timeout: 0 }).catch(() => undefined);
          console.error(`[db] no answer from the database within ${ms} ms; connection pool replaced`);
        }
        reject(new DatabaseTimeoutError(ms));
      }, ms);
    });
    return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
  }

  const run = (pool: postgres.Sql<never>, s: postgres.Sql<never> | postgres.TransactionSql<never>): Queryable => ({
    async query<T>(text: string, params: SqlParam[] = []): Promise<T[]> {
      const rows = await guard(pool, s.unsafe(text, params as postgres.ParameterOrJSON<never>[]), timeoutMs);
      return rows as unknown as T[];
    },
  });

  return {
    kind: "postgres",
    query<T = Record<string, unknown>>(text: string, params?: SqlParam[]): Promise<T[]> {
      const pool = sql as unknown as postgres.Sql<never>;
      return run(pool, pool).query<T>(text, params);
    },
    async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
      const pool = sql as unknown as postgres.Sql<never>;
      // Every statement is guarded; the whole transaction (BEGIN / COMMIT included) gets more room.
      const result = await guard(pool, pool.begin(async (t) => fn(run(pool, t as unknown as postgres.TransactionSql<never>))), timeoutMs * 3);
      return result as T;
    },
  };
}
