/**
 * Minimal database abstraction shared by the production driver (postgres.js -> Supabase Postgres)
 * and the demo driver (embedded PGlite). Queries are always parameterised ($1, $2, ...).
 *
 * Conventions that keep both drivers identical:
 *  - jsonb parameters are passed as JSON strings and cast in SQL ($1::jsonb)
 *  - timestamps are passed as ISO strings and cast in SQL ($1::timestamptz)
 *  - arrays are passed as JSON strings (see sqlJsonArray helper)
 *  - int8 / numeric results are parsed to JS numbers, date results stay "YYYY-MM-DD" strings
 */
export type SqlParam = string | number | boolean | null | Date | Uint8Array;

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: SqlParam[]): Promise<T[]>;
}

export interface Db extends Queryable {
  readonly kind: "postgres" | "pglite";
  /** Runs fn inside a single transaction. Throwing rolls back. */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
}

export async function one<T>(q: Queryable, text: string, params?: SqlParam[]): Promise<T> {
  const rows = await q.query<T>(text, params);
  if (rows.length === 0) throw new Error("Expected one row, got none");
  return rows[0] as T;
}

export async function maybeOne<T>(q: Queryable, text: string, params?: SqlParam[]): Promise<T | null> {
  const rows = await q.query<T>(text, params);
  return (rows[0] as T | undefined) ?? null;
}

export function jsonParam(value: unknown): string {
  return JSON.stringify(value ?? null);
}
