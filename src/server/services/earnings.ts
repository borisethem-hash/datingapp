import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, maybeOne, one } from "@/server/db";
import { jstStartOfDay, jstStartOfMonth } from "@/domain/time";
import { Errors } from "@/server/errors";
import { getPaymentProvider, isDefinitiveProviderError } from "@/server/providers/payments";
import { audit } from "./audit";
import { balances, move } from "./ledger";
import { notify, notifyStaff } from "./notifications";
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
      const cur = await one<{ status: string; net_amount: number; reversed_amount: number }>(
        q,
        "select status, net_amount, reversed_amount from public.earnings where id = $1 for update",
        [e.id],
      );
      if (cur.status !== "held") return;
      await q.query("update public.earnings set status = 'available', available_at = now() where id = $1", [e.id]);
      await move(q, {
        creatorId: e.creator_id,
        mode: e.mode,
        entryType: "hold_released",
        from: "held",
        to: "available",
        // Read under the lock: a refund may have been booked since the list above was loaded.
        amount: cur.net_amount - cur.reversed_amount,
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
 *
 * The amount is the ledger's available balance: refunds and disputes on money that had already been
 * paid out leave a negative entry there, so they are settled with this payout.
 */
export async function runPayouts(): Promise<{ created: number; failed: number; skipped: number; waitingForFunds: number }> {
  const db = await getDb();
  const settings = await getSettings();
  const provider = await getPaymentProvider();
  const creators = await db.query<{ creator_id: string; account_row: string | null; account_id: string | null; payouts_enabled: boolean | null }>(
    `select e.creator_id, ca.id as account_row, ca.provider_account_id as account_id, ca.payouts_enabled
     from public.earnings e
     left join public.connected_accounts ca on ca.creator_id = e.creator_id and ca.mode = e.mode
     where e.status = 'available' and e.mode = $1
     group by e.creator_id, ca.id, ca.provider_account_id, ca.payouts_enabled`,
    [provider.mode],
  );
  let created = 0;
  let failed = 0;
  let skipped = 0;
  let waitingForFunds = 0;
  for (const c of creators) {
    const accountId = c.account_id;
    const accountRow = c.account_row;
    if (!accountId || !accountRow || !c.payouts_enabled) {
      skipped++;
      continue;
    }
    const estimate = (await balances(c.creator_id, provider.mode)).available;
    if (estimate < settings.minPayoutAmount) {
      skipped++;
      continue;
    }
    // Card payments need a few days to settle into the connected account. Not an error: try again next run.
    let funds: number;
    try {
      funds = await provider.availableBalance(accountId);
    } catch (e) {
      console.warn("[payouts] balance check failed", c.creator_id, e instanceof Error ? e.message : "unknown");
      failed++;
      continue;
    }
    const payoutId = randomUUID();
    const key = `payout:${c.creator_id}:${payoutId}`;
    const prepared = await db.tx(async (q): Promise<{ amount: number } | "skip" | "funds"> => {
      // Serialise payouts of one creator, then read everything under the lock.
      await q.query("select id from public.connected_accounts where id = $1 for update", [accountRow]);
      const rows = await q.query<{ id: string; amount: number }>(
        `select id, (net_amount - reversed_amount) as amount from public.earnings
         where creator_id = $1 and status = 'available' and mode = $2 order by created_at for update`,
        [c.creator_id, provider.mode],
      );
      const total = rows.reduce((sum, r) => sum + r.amount, 0);
      const amount = Math.min(total, (await balances(c.creator_id, provider.mode, q)).available);
      if (rows.length === 0 || amount < settings.minPayoutAmount) return "skip";
      if (amount > funds) return "funds";
      await q.query(
        `insert into public.payouts (id, creator_id, connected_account_id, amount, status, mode, idempotency_key)
         values ($1, $2, $3, $4, 'processing', $5, $6)`,
        [payoutId, c.creator_id, accountRow, amount, provider.mode, key],
      );
      for (const r of rows) {
        await q.query("update public.earnings set status = 'processing', payout_id = $2 where id = $1", [r.id, payoutId]);
      }
      await move(q, {
        creatorId: c.creator_id,
        mode: provider.mode,
        entryType: "payout_started",
        from: "available",
        to: "processing",
        amount,
        payoutId,
        idempotencyKey: `${key}:start`,
        memo: amount < total ? `出金処理開始（返金等の相殺 ${total - amount}円）` : "出金処理開始",
      });
      return { amount };
    });
    if (prepared === "funds") {
      waitingForFunds++;
      continue;
    }
    if (prepared === "skip") {
      skipped++;
      continue;
    }
    const ok = await sendPayout({ id: payoutId, creatorId: c.creator_id, accountId, amount: prepared.amount, key });
    if (ok) created++;
    else failed++;
  }
  // Demo payouts settle on the next run (simulated bank transfer).
  if (provider.kind === "demo") {
    const pending = await db.query<{ id: string }>(
      "select id from public.payouts where mode = 'demo' and status = 'processing' and created_at < now() - interval '1 minute'",
    );
    for (const p of pending) await applyPayoutStatusById(p.id, "paid", null);
  }
  return { created, failed, skipped, waitingForFunds };
}

/** Hands one prepared payout to the provider. Unknown outcomes stay "processing" for reconcilePayouts(). */
async function sendPayout(p: { id: string; creatorId: string; accountId: string; amount: number; key: string }): Promise<boolean> {
  const db = await getDb();
  const provider = await getPaymentProvider();
  try {
    const res = await provider.createPayout({
      accountId: p.accountId,
      amount: p.amount,
      idempotencyKey: p.key,
      metadata: { payoutId: p.id, creatorId: p.creatorId },
    });
    await db.query("update public.payouts set provider_payout_id = $2, arrival_date = $3::date, failure_message = null where id = $1", [p.id, res.payoutId, res.arrivalDate]);
    if (res.status === "paid") await applyPayoutStatusById(p.id, "paid", null);
    if (res.status === "failed") await applyPayoutStatusById(p.id, "failed", "payout failed");
    return res.status !== "failed";
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 300) : "payout failed";
    if (isDefinitiveProviderError(e)) {
      await applyPayoutStatusById(p.id, "failed", message);
      await notifyStaff({ title: "出金に失敗しました", body: message, link: "/admin/payouts", adminOnly: true });
    } else {
      // Timeout / 5xx: the payout may exist. Repeated later with the same idempotency key.
      console.error("[payouts] outcome unknown, will be reconciled", p.id, message);
    }
    return false;
  }
}

/** Idempotency keys are only guaranteed for 24 hours; after that an unanswered payout needs a human. */
const PAYOUT_RETRY_HOURS = 20;

/** Cron: finishes payouts whose request got no answer and payouts whose webhook never arrived. */
export async function reconcilePayouts(): Promise<{ resent: number; checked: number; needsReview: number }> {
  const db = await getDb();
  const provider = await getPaymentProvider();
  const rows = await db.query<{ id: string; creator_id: string; amount: number; idempotency_key: string; provider_payout_id: string | null; account_id: string | null; expired: boolean; failure_message: string | null }>(
    `select po.id, po.creator_id, po.amount, po.idempotency_key, po.provider_payout_id, ca.provider_account_id as account_id, po.failure_message,
            po.created_at < now() - make_interval(hours => $2) as expired
     from public.payouts po left join public.connected_accounts ca on ca.id = po.connected_account_id
     where po.status = 'processing' and po.mode = $1
       and ((po.provider_payout_id is null and po.created_at < now() - interval '5 minutes')
            or (po.provider_payout_id is not null and po.updated_at < now() - interval '6 hours'))
     order by po.updated_at limit 100`,
    [provider.mode, PAYOUT_RETRY_HOURS],
  );
  let resent = 0;
  let checked = 0;
  let needsReview = 0;
  for (const r of rows) {
    if (!r.account_id) continue;
    if (!r.provider_payout_id) {
      if (!r.expired) {
        await sendPayout({ id: r.id, creatorId: r.creator_id, accountId: r.account_id, amount: r.amount, key: r.idempotency_key });
        resent++;
      } else {
        needsReview++;
        if (!r.failure_message) {
          await db.query("update public.payouts set failure_message = '結果未確認：Stripe の管理画面で出金の有無を確認してください' where id = $1", [r.id]);
          await notifyStaff({ title: "結果を確認できない出金があります", body: `出金ID: ${r.id}`, link: "/admin/payouts", adminOnly: true });
        }
      }
      continue;
    }
    try {
      const state = await provider.retrievePayout(r.account_id, r.provider_payout_id);
      checked++;
      if (state.status === "processing") await db.query("update public.payouts set updated_at = now(), arrival_date = coalesce($2::date, arrival_date) where id = $1", [r.id, state.arrivalDate]);
      else await applyPayoutStatusById(r.id, state.status, state.failureMessage);
    } catch (e) {
      console.warn("[payouts] status check failed", r.id, e instanceof Error ? e.message : "unknown");
    }
  }
  return { resent, checked, needsReview };
}

/** Admin: settles a payout whose outcome could not be determined automatically. */
export async function resolvePayoutManually(actorId: string, payoutId: string, status: "paid" | "failed", ipHash?: string): Promise<void> {
  const db = await getDb();
  const row = await maybeOne<{ id: string }>(
    db,
    `select id from public.payouts where id = $1 and status = 'processing' and provider_payout_id is null
       and created_at < now() - make_interval(hours => $2)`,
    [payoutId, PAYOUT_RETRY_HOURS],
  );
  if (!row) throw Errors.conflict("この出金は手動で処理できる状態ではありません");
  await applyPayoutStatusById(payoutId, status, status === "failed" ? "運営が未送金と確認" : null);
  await audit(db, { actorId, action: `payout.resolve.${status}`, targetType: "payout", targetId: payoutId, ipHash });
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
      // Reversed while the payout was in flight: it WAS paid (the reversal is a debt in the ledger).
      await q.query("update public.earnings set paid_at = now() where payout_id = $1 and status = 'reversed' and paid_at is null", [p.id]);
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
      await q.query("update public.earnings set payout_id = null where payout_id = $1 and status = 'reversed'", [p.id]);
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
