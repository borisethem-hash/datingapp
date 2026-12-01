import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite, types } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import type { Db, Queryable, SqlParam } from "./types";
import { loadDemoSql, loadMigrations, loadSeedSql } from "./migrations";

/**
 * Embedded PostgreSQL (WASM) used for DEMO mode and integration tests.
 * It runs the very same migration files as Supabase, so constraints, exclusion constraints,
 * triggers and RLS policies behave identically.
 */

const parsers = {
  [types.INT8]: (v: string) => Number(v),
  [types.NUMERIC]: (v: string) => Number(v),
  [types.DATE]: (v: string) => v,
};

/** Demo databases created before migrations were tracked contain everything up to this file. */
const UNTRACKED_BASELINE = "20261130000100_harden_profile_cards.sql";

function wrap(pg: PGlite | Parameters<Parameters<PGlite["transaction"]>[0]>[0]): Queryable {
  return {
    async query<T>(text: string, params: SqlParam[] = []): Promise<T[]> {
      const res = await pg.query<T>(text, params as unknown[]);
      return res.rows;
    },
  };
}

/** Applies migrations that this (persisted) demo database has not seen yet. */
async function migrate(pg: PGlite, fresh: boolean): Promise<void> {
  await pg.exec("create table if not exists public.demo_migrations (name text primary key, applied_at timestamptz not null default now())");
  await pg.exec("alter table public.demo_migrations enable row level security");
  const applied = new Set((await pg.query<{ name: string }>("select name from public.demo_migrations")).rows.map((r) => r.name));
  const files = loadMigrations({ includeSupabaseOnly: false });
  if (!fresh && applied.size === 0) {
    for (const f of files.filter((f) => f.name <= UNTRACKED_BASELINE)) applied.add(f.name);
  }
  for (const file of files) {
    if (!applied.has(file.name)) {
      try {
        await pg.exec(file.sql);
      } catch (error) {
        throw new Error(`Migration ${file.name} failed: ${(error as Error).message}`);
      }
    }
    await pg.query("insert into public.demo_migrations (name) values ($1) on conflict do nothing", [file.name]);
  }
  await pg.exec(loadDemoSql("demo-extras.sql"));
}

export async function createPgliteDb(dataDir: string | undefined): Promise<{ db: Db; pg: PGlite; fresh: boolean }> {
  if (dataDir) mkdirSync(path.dirname(dataDir), { recursive: true });
  const pg = new PGlite(dataDir ?? "memory://", {
    extensions: { btree_gist },
    parsers,
  });
  await pg.waitReady;

  const existing = await pg.query<{ exists: boolean }>(
    "select to_regclass('public.profiles') is not null as exists",
  );
  const fresh = !existing.rows[0]?.exists;
  if (fresh) await pg.exec(loadDemoSql("demo-shim.sql"));
  await migrate(pg, fresh);
  if (fresh) await pg.exec(loadSeedSql());

  const base = wrap(pg);
  const db: Db = {
    kind: "pglite",
    query: base.query,
    async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
      return pg.transaction(async (tx) => fn(wrap(tx)));
    },
  };
  return { db, pg, fresh };
}
