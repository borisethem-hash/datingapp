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
export function createPostgresDb(url: string): Db {
  const sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    types: PG_TYPES,
    connection: { application_name: "talkroom", TimeZone: "UTC" },
  });

  const run = (s: postgres.Sql<never> | postgres.TransactionSql<never>): Queryable => ({
    async query<T>(text: string, params: SqlParam[] = []): Promise<T[]> {
      const rows = await s.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
      return rows as unknown as T[];
    },
  });

  const base = run(sql as unknown as postgres.Sql<never>);
  return {
    kind: "postgres",
    query: base.query,
    async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
      const result = await sql.begin(async (t) => fn(run(t as unknown as postgres.TransactionSql<never>)));
      return result as T;
    },
  };
}
