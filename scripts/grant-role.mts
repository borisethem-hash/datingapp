/**
 * Grants (or revokes) a role for an existing account — used to create the first administrator.
 *
 *   node scripts/grant-role.mts <email> <admin|moderator|creator|customer> [--revoke]
 *
 * The account must already exist (sign up through the app first). Uses MIGRATION_DATABASE_URL or
 * DATABASE_URL from .env.local / .env. The change is recorded in public.audit_logs (actor = CLI).
 * Staff roles (admin / moderator) must set up an authenticator app at /admin/mfa on first access.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

const ROLES = ["admin", "moderator", "creator", "customer"] as const;
type Role = (typeof ROLES)[number];

const root = process.cwd();
for (const f of [".env.local", ".env"]) {
  if (existsSync(path.join(root, f))) process.loadEnvFile(path.join(root, f));
}

const args = process.argv.slice(2);
const revoke = args.includes("--revoke");
const [email, roleArg] = args.filter((a) => !a.startsWith("--"));

function usage(msg?: string): never {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error("Usage: node scripts/grant-role.mts <email> <admin|moderator|creator|customer> [--revoke]");
  process.exit(1);
}

if (!email || !roleArg) usage();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) usage(`"${email}" is not a valid e-mail address.`);
if (!(ROLES as readonly string[]).includes(roleArg)) usage(`Unknown role "${roleArg}". Use one of: ${ROLES.join(", ")}.`);
const role = roleArg as Role;

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("MIGRATION_DATABASE_URL / DATABASE_URL is not set (see .env.example).");
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15, onnotice: () => {} });

try {
  const users = await sql<{ id: string; email: string; nickname: string | null; status: string | null }[]>`
    select u.id, u.email, p.nickname, p.status
    from auth.users u left join public.profiles p on p.id = u.id
    where lower(u.email) = lower(${email.trim()})`;
  const user = users[0];
  if (!user) {
    console.error(`No account found for ${email}. Sign up in the app first, then run this command again.`);
    process.exitCode = 1;
  } else if (!user.nickname) {
    console.error(`Account ${email} exists in auth.users but has no public.profiles row (registration incomplete). Log in once and finish onboarding, then retry.`);
    process.exitCode = 1;
  } else {
    const changed = await sql.begin(async (tx) => {
      const rows = revoke
        ? await tx`delete from public.user_roles where user_id = ${user.id} and role = ${role} returning role`
        : await tx`insert into public.user_roles (user_id, role) values (${user.id}, ${role}) on conflict do nothing returning role`;
      if (rows.length > 0) {
        await tx`
          insert into public.audit_logs (actor_id, action, target_type, target_id, details)
          values (null, ${revoke ? "role.revoke" : "role.grant"}, 'user', ${user.id}, ${sql.json({ role, via: "cli" })})`;
      }
      return rows.length > 0;
    });
    const roles = (await sql<{ role: string }[]>`select role from public.user_roles where user_id = ${user.id} order by role`).map((r) => r.role);

    const verb = revoke ? "revoked" : "granted";
    console.log(changed ? `✓ Role "${role}" ${verb} for ${user.email} (${user.nickname}, ${user.id}).` : `· Nothing to do: ${user.email} ${revoke ? "does not have" : "already has"} role "${role}".`);
    console.log(`  Current roles: ${roles.length ? roles.join(", ") : "(none)"}`);
    if (user.status && user.status !== "active") console.log(`  Note: account status is "${user.status}".`);
    if (!revoke && (role === "admin" || role === "moderator")) {
      console.log("  Next: sign in and open /admin — you will be asked to register an authenticator app (TOTP MFA).");
      console.log("        Make sure TOTP is enabled in Supabase → Authentication → Multi-Factor.");
    }
    if (!revoke && role === "creator") {
      console.log('  Note: the "creator" role alone does not create a creator profile. Prefer an invitation from /admin/creators.');
    }
  }
} catch (e) {
  console.error("Failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
