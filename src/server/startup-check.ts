import "server-only";
import { readdirSync } from "node:fs";
import path from "node:path";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";

/**
 * Compares supabase/migrations with the database when the server starts. Running new code against an
 * old schema fails on every page with an unhelpful "column does not exist", so say what to do instead.
 * Never throws: an unreachable database must not prevent the server from starting.
 */
export async function warnAboutPendingMigrations(): Promise<string[]> {
  if (getEnv().demoMode) return []; // the embedded database migrates itself
  try {
    const files = readdirSync(path.join(process.cwd(), "supabase", "migrations")).filter((f) => /^\d+_.+\.sql$/.test(f));
    const db = await getDb();
    const rows = await db.query<{ version: string }>("select version from supabase_migrations.schema_migrations");
    const applied = new Set(rows.map((r) => r.version));
    const pending = files.filter((f) => !applied.has(f.split("_")[0]!)).sort();
    if (pending.length > 0) {
      console.error(
        `\n[startup] データベースに未適用のマイグレーションがあります。"npm run db:migrate" を実行してください。\n${pending.map((f) => `  - ${f}`).join("\n")}\n`,
      );
    }
    return pending;
  } catch (e) {
    console.warn("[startup] migration check skipped:", e instanceof Error ? e.message : "unknown");
    return [];
  }
}
