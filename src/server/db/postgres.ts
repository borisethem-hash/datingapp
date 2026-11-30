import postgres from "postgres";
import type { Db, Queryable, SqlParam } from "./types";

/**
 * Production driver: postgres.js connected to Supabase Postgres (use the transaction pooler URL,
 * port 6543, on serverless platforms). Prepared statements are disabled by default in postgres.js v4,
 * which is what the Supabase pooler requires.
 */
export function createPostgresDb(url: string): Db {
  const sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    types: {
      // int8 and numeric -> number (all money columns are int4; aggregates may be int8/numeric)
      int8: { to: 20, from: [20], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
      numeric: { to: 1700, from: [1700], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
      date: { to: 1082, from: [1082], serialize: (v: string) => v, parse: (v: string) => v },
    },
    connection: { application_name: "talkroom", TimeZone: "UTC" },
  });

  const run = (s: postgres.Sql | postgres.TransactionSql): Queryable => ({
    async query<T>(text: string, params: SqlParam[] = []): Promise<T[]> {
      const rows = await s.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
      return rows as unknown as T[];
    },
  });

  const base = run(sql);
  return {
    kind: "postgres",
    query: base.query,
    async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
      const result = await sql.begin(async (t) => fn(run(t)));
      return result as T;
    },
  };
}
