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

function wrap(pg: PGlite | Parameters<Parameters<PGlite["transaction"]>[0]>[0]): Queryable {
  return {
    async query<T>(text: string, params: SqlParam[] = []): Promise<T[]> {
      const res = await pg.query<T>(text, params as unknown[]);
      return res.rows;
    },
  };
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
  if (fresh) {
    await pg.exec(loadDemoSql("demo-shim.sql"));
    for (const file of loadMigrations({ includeSupabaseOnly: false })) {
      try {
        await pg.exec(file.sql);
      } catch (error) {
        throw new Error(`Migration ${file.name} failed: ${(error as Error).message}`);
      }
    }
    await pg.exec(loadDemoSql("demo-extras.sql"));
    await pg.exec(loadSeedSql());
  }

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
