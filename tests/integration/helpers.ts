import { getDb, maybeOne, one } from "@/server/db";
import { loadSessionUser, type SessionUser } from "@/server/auth/session";
import { DEMO_ACCOUNTS } from "@/server/demo/seed";

export async function userByEmail(email: string): Promise<SessionUser> {
  const db = await getDb();
  const row = await one<{ id: string }>(db, "select id from auth.users where email = $1", [email]);
  const u = await loadSessionUser(row.id);
  if (!u) throw new Error(`user not found: ${email}`);
  return { ...u, aal: null, mfaEnrolled: false };
}

export async function demoCustomer() {
  return userByEmail(DEMO_ACCOUNTS.customer);
}

export async function demoCreator() {
  const u = await userByEmail(DEMO_ACCOUNTS.creator);
  return u as SessionUser & { creatorId: string };
}

export async function otherCustomer(n = 1) {
  return userByEmail(`demo-customer${n}@example.com`);
}

/** Puts a creator in "human" mode (fresh heartbeat, online) so the demo autopilot stays out of the way. */
export async function setHumanOnline(creatorId: string) {
  const db = await getDb();
  await db.query("update public.creator_status set status = 'online', last_heartbeat_at = now() where creator_id = $1", [creatorId]);
}

export async function sessionRow(id: string) {
  const db = await getDb();
  return one<Record<string, unknown> & { status: string; final_amount: number | null; billable_seconds: number | null; billed_minutes: number | null }>(
    db,
    "select * from public.call_sessions where id = $1",
    [id],
  );
}

export async function paymentRow(sessionId: string) {
  const db = await getDb();
  return one<{ id: string; status: string; captured_amount: number; refunded_amount: number; authorized_amount: number }>(
    db,
    "select * from public.payments where call_session_id = $1",
    [sessionId],
  );
}

export async function earningRow(sessionId: string) {
  const db = await getDb();
  return maybeOne<{ id: string; status: string; net_amount: number; reversed_amount: number; platform_fee: number; gross_amount: number }>(
    db,
    "select * from public.earnings where call_session_id = $1",
    [sessionId],
  );
}

export async function ledgerSum(creatorId: string, bucket: string) {
  const db = await getDb();
  const r = await one<{ total: number }>(
    db,
    "select coalesce(sum(amount), 0)::float8 as total from public.ledger_entries where creator_id = $1 and bucket = $2",
    [creatorId, bucket],
  );
  return r.total;
}
