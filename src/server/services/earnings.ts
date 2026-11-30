import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, maybeOne, one } from "@/server/db";
import { jstStartOfDay, jstStartOfMonth } from "@/domain/time";
import { getPaymentProvider } from "@/server/providers/payments";
import { balances, move } from "./ledger";
import { notify } from "./notifications";
import { getSettings } from "./settings";

/** Cron: earnings whose hold period ended become "available" (ledger held -> available). */
export async function releaseHeldEarnings(): Promise<number> {
  const db = await getDb();
  const due = await db.query<{ id: string; creator_id: string; net_amount: number; reversed_amount: number; mode: "demo" | "test" | "live" }>(
    "select id, creator_id, net_amount, reversed_amount, mode from public.earnings where status = 'held' and hold_until <= now() limit 500",
  );
  let released = 0;
  for (const e of due) {
    await db.tx(async (q) => {
      const cur = await one<{ status: string }>(q, "select status from public.earnings where id = $1 for update", [e.id]);
      if (cur.status !== "held") return;
      await q.query("update public.earnings set status = 'available', available_at = now() where id = $1", [e.id]);
      await move(q, {
        creatorId: e.creator_id,
        mode: e.mode,
        entryType: "hold_released",
        from: "held",
        to: "available",
        amount: e.net_amount - e.reversed_amount,
        earningId: e.id,
        idempotencyKey: `release:${e.id}`,
        memo: "保留期間終了",
      });
      released++;
    });
  }
  return released;
}

/**
 * Cron: pays out available earnings per creator through the payment provider.
 * Only earnings whose mode matches the active provider (demo / test / live) are touched, so demo
 * money can never reach a real payout. One payout row per run per creator, idempotent by key.
 */
export async function runPayouts(): Promise<{ created: number; failed: number; skipped: number }> {
  const db = await getDb();
  const settings = await getSettings();
  const provider = await getPaymentProvider();
  const creators = await db.query<{ creator_id: string; total: number; account_row: string | null; account_id: string | null; payouts_enabled: boolean | null; user_id: string }>(
    `select e.creator_id, sum(e.net_amount - e.reversed_amount)::int as total,
            ca.id as account_row, ca.provider_account_id as account_id, ca.payouts_enabled, c.user_id
     from public.earnings e
     join public.creator_profiles c on c.id = e.creator_id
     left join public.connected_accounts ca on ca.creator_id = e.creator_id and ca.mode = e.mode
     where e.status = 'available' and e.mode = $1
     group by e.creator_id, ca.id, ca.provider_account_id, ca.payouts_enabled, c.user_id`,
    [provider.mode],
  );
  let created = 0;
  let failed = 0;
  let skipped = 0;
  for (const c of creators) {
    // Never pay out a negative / reversed balance, and respect the minimum payout amount.
    const ledger = await balances(c.creator_id, provider.mode);
    const payable = Math.min(c.total, ledger.available);
    if (payable < settings.minPayoutAmount || !c.account_id || !c.payouts_enabled || !c.account_row) {
      skipped++;
      continue;
    }
    const payoutId = randomUUID();
    const key = `payout:${c.creator_id}:${payoutId}`;
    const earningIds = await db.tx(async (q) => {
      const rows = await q.query<{ id: string; amount: number }>(
        `select id, (net_amount - reversed_amount) as amount from public.earnings
         where creator_id = $1 and status = 'available' and mode = $2 order by created_at for update`,
        [c.creator_id, provider.mode],
      );
      let sum = 0;
      const picked: { id: string; amount: number }[] = [];
      for (const r of rows) {
        if (sum + r.amount > payable) break;
        sum += r.amount;
        picked.push(r);
      }
      if (sum < settings.minPayoutAmount || picked.length === 0) return null;
      await q.query(
        `insert into public.payouts (id, creator_id, connected_account_id, amount, status, mode, idempotency_key)
         values ($1, $2, $3, $4, 'processing', $5, $6)`,
        [payoutId, c.creator_id, c.account_row, sum, provider.mode, key],
      );
      for (const r of picked) {
        await q.query("update public.earnings set status = 'processing', payout_id = $2 where id = $1", [r.id, payoutId]);
      }
      await move(q, {
        creatorId: c.creator_id,
        mode: provider.mode,
        entryType: "payout_started",
        from: "available",
        to: "processing",
        amount: sum,
        payoutId,
        idempotencyKey: `${key}:start`,
        memo: "出金処理開始",
      });
      return { sum, ids: picked.map((p) => p.id) };
    });
    if (!earningIds) {
      skipped++;
      continue;
    }
    try {
      const res = await provider.createPayout({
        accountId: c.account_id,
        amount: earningIds.sum,
        idempotencyKey: key,
        metadata: { payoutId, creatorId: c.creator_id },
      });
      await db.query("update public.payouts set provider_payout_id = $2, arrival_date = $3::date where id = $1", [payoutId, res.payoutId, res.arrivalDate]);
      if (res.status === "paid") await applyPayoutStatus(res.payoutId, "paid", null);
      created++;
    } catch (e) {
      await applyPayoutStatusById(payoutId, "failed", e instanceof Error ? e.message.slice(0, 300) : "payout failed");
      failed++;
    }
  }
  // Demo payouts settle on the next run (simulated bank transfer).
  if (provider.kind === "demo") {
    const pending = await db.query<{ id: string }>(
      "select id from public.payouts where mode = 'demo' and status = 'processing' and created_at < now() - interval '1 minute'",
    );
    for (const p of pending) await applyPayoutStatusById(p.id, "paid", null);
  }
  return { created, failed, skipped };
}

export async function applyPayoutStatus(providerPayoutId: string, status: "paid" | "failed", failureMessage: string | null): Promise<void> {
  const db = await getDb();
  const row = await maybeOne<{ id: string }>(db, "select id from public.payouts where provider_payout_id = $1", [providerPayoutId]);
  if (row) await applyPayoutStatusById(row.id, status, failureMessage);
}

export async function applyPayoutStatusById(payoutId: string, status: "paid" | "failed", failureMessage: string | null): Promise<void> {
  const db = await getDb();
  const result = await db.tx(async (q) => {
    const p = await maybeOne<{ id: string; creator_id: string; amount: number; status: string; mode: "demo" | "test" | "live" }>(
      q,
      "select id, creator_id, amount, status, mode from public.payouts where id = $1 for update",
      [payoutId],
    );
    if (!p || p.status !== "processing") return null;
    await q.query("update public.payouts set status = $2, failure_message = $3 where id = $1", [p.id, status, failureMessage]);
    if (status === "paid") {
      await q.query("update public.earnings set status = 'paid', paid_at = now() where payout_id = $1 and status = 'processing'", [p.id]);
      await move(q, {
        creatorId: p.creator_id,
        mode: p.mode,
        entryType: "payout_paid",
        from: "processing",
        to: "paid",
        amount: p.amount,
        payoutId: p.id,
        idempotencyKey: `payout-paid:${p.id}`,
        memo: "出金完了",
      });
    } else {
      await q.query("update public.earnings set status = 'available', payout_id = null where payout_id = $1 and status = 'processing'", [p.id]);
      await move(q, {
        creatorId: p.creator_id,
        mode: p.mode,
        entryType: "payout_failed",
        from: "processing",
        to: "available",
        amount: p.amount,
        payoutId: p.id,
        idempotencyKey: `payout-failed:${p.id}`,
        memo: "出金失敗（次回に再試行）",
      });
    }
    const user = await one<{ user_id: string }>(q, "select user_id from public.creator_profiles where id = $1", [p.creator_id]);
    return { userId: user.user_id, amount: p.amount };
  });
  if (result) {
    await notify({
      userId: result.userId,
      type: "payout",
      title: status === "paid" ? "報酬の出金が完了しました" : "報酬の出金に失敗しました",
      body:
        status === "paid"
          ? `${result.amount.toLocaleString("ja-JP")}円の出金処理が完了しました。口座への反映は金融機関により異なります。`
          : "受取口座の情報をご確認ください。次回の支払処理で再度実行されます。",
      link: "/creator/payouts",
    });
  }
}

export async function getEarningsSummary(creatorId: string) {
  const db = await getDb();
  const now = new Date();
  const today = jstStartOfDay(now).toISOString();
  const month = jstStartOfMonth(now).toISOString();
  const [ledger, sums, next] = await Promise.all([
    balances(creatorId),
    one<{
      today_gross: number;
      today_net: number;
      month_gross: number;
      month_net: number;
      total_gross: number;
      total_net: number;
      total_fee: number;
      call_count: number;
      call_seconds: number;
    }>(
      db,
      `select coalesce(sum(case when e.created_at >= $2::timestamptz then e.gross_amount end), 0)::float8 as today_gross,
              coalesce(sum(case when e.created_at >= $2::timestamptz then e.net_amount - e.reversed_amount end), 0)::float8 as today_net,
              coalesce(sum(case when e.created_at >= $3::timestamptz then e.gross_amount end), 0)::float8 as month_gross,
              coalesce(sum(case when e.created_at >= $3::timestamptz then e.net_amount - e.reversed_amount end), 0)::float8 as month_net,
              coalesce(sum(e.gross_amount), 0)::float8 as total_gross,
              coalesce(sum(e.net_amount - e.reversed_amount), 0)::float8 as total_net,
              coalesce(sum(e.platform_fee + e.payment_fee), 0)::float8 as total_fee,
              (select count(*)::int from public.call_sessions s where s.creator_id = $1 and s.status = 'completed' and s.final_amount > 0) as call_count,
              (select coalesce(sum(s.billable_seconds), 0)::float8 from public.call_sessions s where s.creator_id = $1 and s.status = 'completed') as call_seconds
       from public.earnings e where e.creator_id = $1 and e.status <> 'reversed'`,
      [creatorId, today, month],
    ),
    maybeOne<{ hold_until: Date }>(
      db,
      "select hold_until from public.earnings where creator_id = $1 and status = 'held' order by hold_until limit 1",
      [creatorId],
    ),
  ]);
  return { ledger, ...sums, nextReleaseAt: next?.hold_until ?? null };
}

export async function listEarnings(creatorId: string, limit = 50) {
  const db = await getDb();
  return db.query<{
    id: string;
    gross_amount: number;
    platform_fee: number;
    payment_fee: number;
    net_amount: number;
    reversed_amount: number;
    status: string;
    hold_until: Date | null;
    created_at: Date;
    mode: string;
    billed_minutes: number | null;
    customer_nickname: string;
  }>(
    `select e.id, e.gross_amount, e.platform_fee, e.payment_fee, e.net_amount, e.reversed_amount, e.status, e.hold_until, e.created_at, e.mode,
            s.billed_minutes, pc.nickname as customer_nickname
     from public.earnings e
     join public.call_sessions s on s.id = e.call_session_id
     join public.public_profile_cards pc on pc.id = s.customer_id
     where e.creator_id = $1 order by e.created_at desc limit $2`,
    [creatorId, limit],
  );
}

export async function listPayouts(creatorId: string) {
  const db = await getDb();
  return db.query<{ id: string; amount: number; status: string; arrival_date: string | null; failure_message: string | null; created_at: Date; mode: string }>(
    "select id, amount, status, arrival_date, failure_message, created_at, mode from public.payouts where creator_id = $1 order by created_at desc limit 100",
    [creatorId],
  );
}

export async function dailyEarningsSeries(creatorId: string, days = 30) {
  const db = await getDb();
  return db.query<{ day: string; gross: number; net: number; calls: number }>(
    `select to_char((e.created_at at time zone 'Asia/Tokyo')::date, 'YYYY-MM-DD') as day,
            sum(e.gross_amount)::float8 as gross, sum(e.net_amount - e.reversed_amount)::float8 as net, count(*)::int as calls
     from public.earnings e
     where e.creator_id = $1 and e.created_at >= now() - make_interval(days => $2) and e.status <> 'reversed'
     group by 1 order by 1`,
    [creatorId, days],
  );
}
