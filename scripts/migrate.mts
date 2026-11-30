/**
 * Applies supabase/migrations/*.sql (in order) and supabase/seed.sql to the Supabase database.
 *
 *   npm run db:migrate            apply pending migrations + seed
 *   npm run db:migrate -- --status   list applied / pending migrations only
 *
 * Applied versions are recorded in supabase_migrations.schema_migrations — the same table the
 * Supabase CLI uses — so `supabase db push` later sees them as already applied.
 * Each migration runs in its own transaction: a failure rolls that file back completely.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

const root = process.cwd();
for (const f of [".env.local", ".env"]) {
  if (existsSync(path.join(root, f))) process.loadEnvFile(path.join(root, f));
}

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("MIGRATION_DATABASE_URL / DATABASE_URL is not set (see .env.example).");
  process.exit(1);
}
const statusOnly = process.argv.includes("--status");

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15, onnotice: () => {} });

function host(u: string): string {
  try {
    const p = new URL(u);
    return `${p.hostname}:${p.port || "5432"}`;
  } catch {
    return "(unparseable url)";
  }
}

try {
  console.log(`Connecting to ${host(url)} …`);
  await sql`select 1`;
  await sql.unsafe(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      statements text[],
      name text
    );
  `);
  const applied = new Set((await sql<{ version: string }[]>`select version from supabase_migrations.schema_migrations`).map((r) => r.version));
  const dir = path.join(root, "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();

  let ran = 0;
  for (const file of files) {
    const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
    const name = rest.join("_");
    if (applied.has(version!)) {
      console.log(`  ✓ ${file}`);
      continue;
    }
    if (statusOnly) {
      console.log(`  · ${file} (pending)`);
      continue;
    }
    const body = readFileSync(path.join(dir, file), "utf8");
    process.stdout.write(`  → ${file} … `);
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx.unsafe("insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)", [
          version!,
          name,
          [body],
        ]);
      });
      console.log("applied");
      ran++;
    } catch (e) {
      console.log("FAILED");
      const err = e as { message?: string; detail?: string; hint?: string; position?: string };
      console.error(`\n${file}: ${err.message ?? e}`);
      if (err.detail) console.error(`detail: ${err.detail}`);
      if (err.hint) console.error(`hint: ${err.hint}`);
      if (err.position) {
        const pos = Number(err.position);
        const line = body.slice(0, pos).split("\n").length;
        console.error(`at line ${line}: ${body.split("\n")[line - 1]?.trim()}`);
      }
      process.exitCode = 1;
      break;
    }
  }

  if (!statusOnly && process.exitCode !== 1) {
    const seed = path.join(root, "supabase", "seed.sql");
    if (existsSync(seed)) {
      await sql.unsafe(readFileSync(seed, "utf8"));
      console.log("  ✓ seed.sql (master data, idempotent)");
    }
    console.log(ran ? `Done: ${ran} migration(s) applied.` : "Database is up to date.");
  }
} catch (e) {
  console.error("Migration failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
