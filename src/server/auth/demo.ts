import "server-only";
import { cookies } from "next/headers";
import { getDb, maybeOne } from "@/server/db";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/server/crypto";

/**
 * DEMO-MODE authentication. Mirrors Supabase Auth semantics on top of the embedded database:
 * auth.users rows + an opaque random session token in an httpOnly cookie (only its hash is stored).
 */
export const DEMO_SESSION_COOKIE = "tr_demo_session";
const SESSION_DAYS = 7;

export async function demoCurrentUserId(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(DEMO_SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const row = await maybeOne<{ user_id: string }>(
    db,
    `select s.user_id from public.demo_sessions s
     join auth.users u on u.id = s.user_id and u.deleted_at is null
     where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
  return row?.user_id ?? null;
}

export async function demoCreateSession(userId: string): Promise<void> {
  const token = randomToken();
  const db = await getDb();
  await db.query(
    `insert into public.demo_sessions (token_hash, user_id, expires_at)
     values ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), userId, SESSION_DAYS],
  );
  const store = await cookies();
  store.set(DEMO_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export async function demoSignOut(): Promise<void> {
  const store = await cookies();
  const token = store.get(DEMO_SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.query("delete from public.demo_sessions where token_hash = $1", [sha256(token)]);
  }
  store.delete(DEMO_SESSION_COOKIE);
}

export async function demoSignIn(email: string, password: string): Promise<string | null> {
  const db = await getDb();
  const user = await maybeOne<{ id: string; encrypted_password: string | null }>(
    db,
    "select id, encrypted_password from auth.users where lower(email) = lower($1) and deleted_at is null",
    [email],
  );
  // Always run a hash comparison to keep timing similar for unknown e-mails.
  const ok = await verifyPassword(password, user?.encrypted_password ?? "scrypt$AAAA$AAAA");
  if (!user || !ok) return null;
  await demoCreateSession(user.id);
  return user.id;
}

export async function demoSignUp(email: string, password: string, nickname: string): Promise<{ id: string } | "exists"> {
  const db = await getDb();
  const exists = await maybeOne(db, "select 1 from auth.users where lower(email) = lower($1)", [email]);
  if (exists) return "exists";
  const hash = await hashPassword(password);
  const row = await maybeOne<{ id: string }>(
    db,
    `insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data)
     values (lower($1), $2, now(), jsonb_build_object('nickname', $3::text)) returning id`,
    [email, hash, nickname],
  );
  return { id: row!.id };
}

export async function demoCreatePasswordReset(email: string): Promise<string | null> {
  const db = await getDb();
  const user = await maybeOne<{ id: string }>(
    db,
    "select id from auth.users where lower(email) = lower($1) and deleted_at is null",
    [email],
  );
  if (!user) return null;
  const token = randomToken();
  await db.query(
    "insert into public.demo_password_resets (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')",
    [sha256(token), user.id],
  );
  return token;
}

export async function demoCompletePasswordReset(token: string, password: string): Promise<boolean> {
  const db = await getDb();
  return db.tx(async (q) => {
    const row = await maybeOne<{ user_id: string }>(
      q,
      `update public.demo_password_resets set used_at = now()
       where token_hash = $1 and used_at is null and expires_at > now() returning user_id`,
      [sha256(token)],
    );
    if (!row) return false;
    await q.query("update auth.users set encrypted_password = $1, updated_at = now() where id = $2", [
      await hashPassword(password),
      row.user_id,
    ]);
    await q.query("delete from public.demo_sessions where user_id = $1", [row.user_id]);
    return true;
  });
}

export async function demoUpdatePassword(userId: string, password: string): Promise<void> {
  const db = await getDb();
  await db.query("update auth.users set encrypted_password = $1, updated_at = now() where id = $2", [
    await hashPassword(password),
    userId,
  ]);
}

export async function demoDeleteAuthUser(userId: string): Promise<void> {
  const db = await getDb();
  await db.query(
    "update auth.users set deleted_at = now(), email = 'deleted+' || id || '@invalid.local', encrypted_password = null where id = $1",
    [userId],
  );
  await db.query("delete from public.demo_sessions where user_id = $1", [userId]);
}
