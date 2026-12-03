/**
 * Test accounts for trying out the service on a real Supabase project.
 *
 *   npm run test-accounts            create / refresh test1@gmail.com … test10@gmail.com (password "password")
 *   npm run test-accounts -- --remove  delete them again (and their images)
 *
 * Requires every migration to be applied first (npm run db:migrate). Uses NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SERVICE_ROLE_KEY and MIGRATION_DATABASE_URL / DATABASE_URL from .env.local / .env.
 * Remove the accounts before opening the service to the public.
 */
import { existsSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import postgres from "postgres";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { removeTestAccounts, seedTestAccounts, type SeedDb, type SeedDeps } from "./lib/test-accounts.mts";

const root = process.cwd();
for (const f of [".env.local", ".env"]) {
  if (existsSync(path.join(root, f))) process.loadEnvFile(path.join(root, f));
}
const remove = process.argv.includes("--remove");

function fail(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

if (process.env.DEMO_MODE === "true") fail("DEMO_MODE=true: the demo database already contains demo accounts. Run this against Supabase only.");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!supabaseUrl || !serviceKey || !dbUrl) fail("NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL must be set (see .env.example).");

const sql = postgres(dbUrl, { max: 1, prepare: false, connect_timeout: 15, onnotice: () => {} });
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const asQueryable = (s: postgres.Sql | postgres.TransactionSql) => ({
  async query<T>(text: string, params: unknown[] = []): Promise<T[]> {
    return (await s.unsafe(text, params as postgres.ParameterOrJSON<never>[])) as unknown as T[];
  },
});
const db: SeedDb = {
  ...asQueryable(sql),
  tx: (fn) => sql.begin((t) => fn(asQueryable(t))) as never,
};

const PRIVATE_BUCKET = "identity-documents";
const publicMarker = (bucket: string) => `/storage/v1/object/public/${bucket}/`;

const deps: SeedDeps = {
  db,
  async ensureAuthUser(email, password, nickname) {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nickname } });
    if (data.user) return { id: data.user.id, created: true };
    if (error?.code !== "email_exists" && error?.code !== "user_already_exists") {
      if (error?.code === "weak_password") {
        fail(`Supabase rejected the password for ${email} as too weak. Relax Authentication → Policies → Password requirements, or change TEST_PASSWORD.`);
      }
      fail(`could not create ${email}: ${error?.code ?? ""} ${error?.message ?? "unknown error"}`);
    }
    const rows = await db.query<{ id: string }>("select id from auth.users where lower(email) = lower($1)", [email]);
    const id = rows[0]?.id ?? fail(`${email} exists but could not be found`);
    const { error: updateError } = await admin.auth.admin.updateUserById(id, { password, email_confirm: true, ban_duration: "none" });
    if (updateError) fail(`could not reset the password of ${email}: ${updateError.message}`);
    return { id, created: false };
  },
  async deleteAuthUser(id, soft) {
    const { error } = await admin.auth.admin.deleteUser(id, soft);
    if (error) throw new Error(error.message);
  },
  async uploadPublic(bucket, ownerId, webp) {
    const p = `${ownerId}/${randomUUID()}.webp`;
    const { error } = await admin.storage.from(bucket).upload(p, webp, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
    if (error) fail(`upload to ${bucket} failed: ${error.message}`);
    return { path: p, url: admin.storage.from(bucket).getPublicUrl(p).data.publicUrl };
  },
  async uploadPrivate(ownerId, webp) {
    const p = `${ownerId}/${randomUUID()}.webp`;
    const { error } = await admin.storage.from(PRIVATE_BUCKET).upload(p, webp, { contentType: "image/webp", cacheControl: "0", upsert: false });
    if (error) fail(`upload to ${PRIVATE_BUCKET} failed: ${error.message} (is the migration 20261201000200_identity_storage applied?)`);
    return p;
  },
  async removePublic(bucket, paths) {
    await admin.storage.from(bucket).remove(paths);
  },
  async removePrivate(paths) {
    await admin.storage.from(PRIVATE_BUCKET).remove(paths);
  },
  pathFromUrl(bucket, url) {
    if (!url?.startsWith(supabaseUrl!)) return null;
    const at = url.indexOf(publicMarker(bucket));
    return at < 0 ? null : decodeURIComponent(url.slice(at + publicMarker(bucket).length).split("?")[0] ?? "");
  },
  async render(svg) {
    const { data, info } = await sharp(Buffer.from(svg)).webp({ quality: 86 }).toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  },
  log: (line) => console.log(line),
};

try {
  await sql`select 1`;
  if (remove) {
    const { deleted, closed } = await removeTestAccounts(deps);
    console.log(`Deleted: ${deleted.length ? deleted.join(", ") : "none"}`);
    if (closed.length) console.log(`Closed and anonymised (they have call / payment / report records): ${closed.join(", ")}`);
  } else {
    // Every migration must be applied: the accounts use columns and tables added by the later ones.
    const files = readdirSync(path.join(root, "supabase", "migrations")).filter((f) => /^\d+_.+\.sql$/.test(f));
    const applied = new Set(
      (await sql<{ version: string }[]>`select version from supabase_migrations.schema_migrations`.catch(() => [])).map((r) => r.version),
    );
    const pending = files.filter((f) => !applied.has(f.split("_")[0]!));
    if (pending.length) fail(`pending migrations: ${pending.join(", ")}. Run "npm run db:migrate" first.`);
    const stored = await sql<{ settings: Record<string, unknown> | string }[]>`select settings from public.platform_settings where id = 1`;
    const raw = stored[0]?.settings;
    const s = (typeof raw === "string" ? JSON.parse(raw) : raw ?? {}) as { termsVersion?: string; privacyVersion?: string };
    await seedTestAccounts(deps, { termsVersion: s.termsVersion ?? "2026-11-draft", privacyVersion: s.privacyVersion ?? "2026-11-draft" });
    console.log("\nDone. Every test account uses the password \"password\".");
    console.log("test10@gmail.com is an administrator: log in now and register an authenticator app at /admin/mfa.");
    console.log('Remove the accounts before going public: npm run test-accounts -- --remove');
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
