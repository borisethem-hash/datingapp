import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
export const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
const DEMO_SQL_DIR = path.join(ROOT, "src", "server", "db", "sql");

export interface SqlFile {
  name: string;
  sql: string;
}

function isSupabaseOnly(sql: string): boolean {
  return sql.trimStart().startsWith("-- @supabase-only");
}

/** Ordered migration files. Supabase-only files (storage / realtime) are skipped for PGlite. */
export function loadMigrations(opts: { includeSupabaseOnly: boolean }): SqlFile[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(path.join(MIGRATIONS_DIR, name), "utf8") }))
    .filter((f) => opts.includeSupabaseOnly || !isSupabaseOnly(f.sql));
}

export function loadSeedSql(): string {
  return readFileSync(path.join(ROOT, "supabase", "seed.sql"), "utf8");
}

export function loadDemoSql(name: "demo-shim.sql" | "demo-extras.sql"): string {
  return readFileSync(path.join(DEMO_SQL_DIR, name), "utf8");
}
