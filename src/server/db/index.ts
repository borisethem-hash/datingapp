import "server-only";
import path from "node:path";
import { ConfigError, getEnv } from "@/server/env";
import type { Db } from "./types";

export type { Db, Queryable, SqlParam } from "./types";
export { one, maybeOne, jsonParam } from "./types";

type GlobalDb = { __talkroomDb?: Promise<Db> };
const g = globalThis as unknown as GlobalDb;

async function init(): Promise<Db> {
  const env = getEnv();
  if (env.demoMode) {
    const { createPgliteDb } = await import("./pglite");
    // Persist to disk locally so the demo survives restarts; serverless hosts get an in-memory DB.
    const dataDir =
      env.demoDbPath === "memory"
        ? undefined
        : env.demoDbPath ?? (process.env.VERCEL ? undefined : path.join(process.cwd(), ".demo-data", "pglite"));
    const { db, fresh } = await createPgliteDb(dataDir);
    if (fresh) {
      const { seedDemoData } = await import("@/server/demo/seed");
      await seedDemoData(db);
    }
    return db;
  }
  if (!env.databaseUrl) {
    throw new ConfigError("database", "DATABASE_URL が設定されていません。Supabase の接続文字列を設定してください。");
  }
  const { createPostgresDb } = await import("./postgres");
  return createPostgresDb(env.databaseUrl);
}

export function getDb(): Promise<Db> {
  if (!g.__talkroomDb) {
    g.__talkroomDb = init().catch((error) => {
      g.__talkroomDb = undefined;
      throw error;
    });
  }
  return g.__talkroomDb;
}

/** Tests only: inject a database instance. */
export function __setDbForTests(db: Db | undefined): void {
  g.__talkroomDb = db ? Promise.resolve(db) : undefined;
}
