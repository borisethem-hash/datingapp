// Quick smoke test: apply shim + migrations + seed to an in-memory PGlite and report.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const pg = new PGlite("memory://", { extensions: { btree_gist } });
await pg.waitReady;
const run = async (label, sql) => {
  try {
    await pg.exec(sql);
    console.log("ok  ", label);
  } catch (e) {
    console.error("FAIL", label, e.message);
    process.exit(1);
  }
};
await run("demo-shim", readFileSync(path.join(root, "src/server/db/sql/demo-shim.sql"), "utf8"));
for (const f of readdirSync(path.join(root, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort()) {
  const sql = readFileSync(path.join(root, "supabase/migrations", f), "utf8");
  if (sql.trimStart().startsWith("-- @supabase-only")) {
    console.log("skip", f);
    continue;
  }
  await run(f, sql);
}
await run("demo-extras", readFileSync(path.join(root, "src/server/db/sql/demo-extras.sql"), "utf8"));
await run("seed", readFileSync(path.join(root, "supabase/seed.sql"), "utf8"));
const t = await pg.query("select count(*)::int as n from pg_tables where schemaname='public'");
const p = await pg.query("select count(*)::int as n from pg_policies where schemaname='public'");
const r = await pg.query("select count(*)::int as n from pg_tables where schemaname='public' and rowsecurity");
console.log("tables", t.rows[0].n, "policies", p.rows[0].n, "rls-enabled", r.rows[0].n);
