import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, type Queryable } from "@/server/db";

export type Bucket = "pending" | "held" | "available" | "processing" | "paid" | "reversed";
export type EntryType =
  | "earning_accrued"
  | "payment_confirmed"
  | "hold_released"
  | "payout_started"
  | "payout_paid"
  | "payout_failed"
  | "refund_reversal"
  | "dispute_reversal"
  | "dispute_reinstated"
  | "adjustment";

interface Common {
  creatorId: string;
  mode: "demo" | "test" | "live";
  entryType: EntryType;
  idempotencyKey: string;
  earningId?: string | null;
  payoutId?: string | null;
  refundId?: string | null;
  disputeId?: string | null;
  memo?: string;
}

/** Inserts ledger rows; returns false when the idempotency key was already used (no-op). */
async function insertEntries(q: Queryable, c: Common, legs: { bucket: Bucket; amount: number }[]): Promise<boolean> {
  const nonZero = legs.filter((l) => l.amount !== 0);
  if (nonZero.length === 0) return false;
  const groupId = randomUUID();
  let first = true;
  for (const [index, leg] of nonZero.entries()) {
    const key = index === 0 ? c.idempotencyKey : `${c.idempotencyKey}#${index}`;
    const rows = await q.query<{ id: number }>(
      `insert into public.ledger_entries
         (creator_id, group_id, bucket, amount, entry_type, earning_id, payout_id, refund_id, dispute_id, mode, idempotency_key, memo)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       on conflict (idempotency_key) do nothing returning id`,
      [
        c.creatorId,
        groupId,
        leg.bucket,
        leg.amount,
        c.entryType,
        c.earningId ?? null,
        c.payoutId ?? null,
        c.refundId ?? null,
        c.disputeId ?? null,
        c.mode,
        key,
        c.memo ?? null,
      ],
    );
    if (first && rows.length === 0) return false; // duplicate request
    first = false;
  }
  return true;
}

/** New money owed to a creator (enters the given bucket). */
export function accrue(q: Queryable, c: Common & { bucket: Bucket; amount: number }): Promise<boolean> {
  return insertEntries(q, c, [{ bucket: c.bucket, amount: c.amount }]);
}

/** Moves an amount between buckets (sum of the group is zero). */
export function move(q: Queryable, c: Common & { from: Bucket; to: Bucket; amount: number }): Promise<boolean> {
  if (c.amount <= 0 || c.from === c.to) return Promise.resolve(false);
  return insertEntries(q, c, [
    { bucket: c.from, amount: -c.amount },
    { bucket: c.to, amount: c.amount },
  ]);
}

export interface Balances {
  pending: number;
  held: number;
  available: number;
  processing: number;
  paid: number;
  reversed: number;
}

export async function balances(creatorId: string, mode?: "demo" | "test" | "live", tx?: Queryable): Promise<Balances> {
  const db = tx ?? (await getDb());
  const rows = await db.query<{ bucket: Bucket; total: number }>(
    `select bucket, coalesce(sum(amount), 0)::float8 as total from public.ledger_entries
     where creator_id = $1 and ($2::text is null or mode = $2) group by bucket`,
    [creatorId, mode ?? null],
  );
  const b: Balances = { pending: 0, held: 0, available: 0, processing: 0, paid: 0, reversed: 0 };
  for (const r of rows) b[r.bucket] = Number(r.total);
  return b;
}

/**
 * Bucket a refund / dispute reversal is taken from. Money that is already on its way to the bank
 * ("processing") or paid out cannot be taken back from there: it becomes a debt against the available
 * balance (which may go negative) and runPayouts() settles it with the creator's next earnings.
 */
export function reversalBucket(status: string): Bucket {
  if (status === "pending" || status === "held") return status;
  return "available";
}
