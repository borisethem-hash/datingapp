import "server-only";
import { randomUUID } from "node:crypto";
import type { Db, Queryable } from "@/server/db/types";
import { hashPassword } from "@/server/crypto";
import { computeCallCharge, authorizationAmount } from "@/domain/pricing";
import { splitRevenue } from "@/domain/fees";
import { holdUntil } from "@/domain/payout";
import { DEFAULT_SETTINGS } from "@/domain/settings";
import { jstDateString } from "@/domain/time";

/**
 * DEMO DATA ONLY. Runs exclusively against the embedded demo database (PGlite) when it is created.
 * Every person here is fictional; every row is flagged is_demo / mode='demo'. Nothing in this file
 * is ever applied to a production Supabase project (see supabase/seed.sql for production master data).
 */
export const DEMO_PASSWORD = "demo-pass-1234";
export const DEMO_ACCOUNTS = {
  customer: "demo-user@example.com",
  creator: "mii@example.com",
  admin: "demo-admin@example.com",
  moderator: "demo-moderator@example.com",
} as const;
export const DEMO_BOT_EMAIL = "demo-bot@example.com";
/** Sentinel heartbeat: demo creators driven by the autopilot appear online without a browser. */
export const AUTOPILOT_HEARTBEAT = "2099-01-01T00:00:00Z";

interface DemoCreator {
  slug: string;
  name: string;
  catch: string;
  intro: string;
  topics: string;
  hours: string;
  price: number;
  categories: string[];
  presence: "online" | "offline" | "busy" | "away";
  schedule: [number, number, number][]; // [dayOfWeek, startHour, endHour]
}

const CREATORS: DemoCreator[] = [
  { slug: "mii", name: "みい", catch: "夜のおしゃべり相手になります", intro: "はじめまして、みいです。カフェ巡りと猫が好きな会社員です。今日あったことや、ちょっとしたモヤモヤを気軽に話してください。聞き役が得意です。", topics: "日常の雑談、仕事の愚痴、猫の話、カフェ情報", hours: "平日 20:00〜24:00 / 土日 13:00〜23:00", price: 300, categories: ["chat", "listener"], presence: "online", schedule: [[1, 20, 24], [3, 20, 24], [5, 20, 24], [6, 13, 23], [0, 13, 23]] },
  { slug: "sakura", name: "さくら", catch: "恋愛の悩み、一緒に整理しましょう", intro: "恋愛相談を中心にお話を聞いています。否定せずに最後まで聞くことを大切にしています。言葉にするだけで気持ちが軽くなることもありますよ。", topics: "恋愛相談、片思い、復縁、人間関係", hours: "毎日 19:00〜23:00", price: 400, categories: ["love", "relationships"], presence: "online", schedule: [[0, 19, 23], [1, 19, 23], [2, 19, 23], [3, 19, 23], [4, 19, 23], [5, 19, 23], [6, 19, 23]] },
  { slug: "haruka", name: "はるか", catch: "キャリアの迷い、壁打ちします", intro: "IT企業で採用とマネジメントを経験してきました。転職やキャリアの悩みを一緒に言語化します。答えを押し付けず、考えを整理するお手伝いをします。", topics: "転職、キャリア相談、職場の人間関係、面接対策", hours: "平日 21:00〜23:30", price: 500, categories: ["work"], presence: "busy", schedule: [[1, 21, 23], [2, 21, 23], [4, 21, 23]] },
  { slug: "yui", name: "ゆい", catch: "アニメとゲームの話ならおまかせ", intro: "アニメ・ゲーム・ライブ配信が大好きです。推しの話、最近ハマっている作品の話、なんでも語りましょう！初心者さんも大歓迎です。", topics: "アニメ、ゲーム、推し活、配信", hours: "土日中心 14:00〜22:00", price: 200, categories: ["hobby", "chat"], presence: "online", schedule: [[6, 14, 22], [0, 14, 22]] },
  { slug: "rin", name: "りん", catch: "ただ話を聞いてほしい夜に", intro: "落ち着いた声でゆっくりお話を聞きます。眠れない夜や、誰かと話したいときにどうぞ。沈黙も大丈夫です。", topics: "話し相手、寝る前の雑談、日常の悩み", hours: "毎日 22:00〜26:00", price: 250, categories: ["listener", "chat"], presence: "away", schedule: [[0, 22, 24], [2, 22, 24], [4, 22, 24], [6, 22, 24]] },
  { slug: "aoi", name: "あおい", catch: "人間関係のモヤモヤ、ほどきます", intro: "家族・友人・職場の人間関係で悩んだ経験から、同じように悩む方のお話を聞いています。整理しながら一緒に考えましょう。", topics: "家族関係、友人関係、職場の人間関係", hours: "平日 19:00〜22:00", price: 350, categories: ["relationships", "work"], presence: "online", schedule: [[1, 19, 22], [2, 19, 22], [3, 19, 22], [4, 19, 22]] },
  { slug: "chiaki", name: "ちあき", catch: "サッカーと筋トレの話をしよう", intro: "学生時代からサッカー一筋。今は社会人の女子チームでプレーしています。スポーツ観戦やトレーニングの話で盛り上がりましょう。", topics: "サッカー、筋トレ、スポーツ観戦", hours: "週末 10:00〜18:00", price: 150, categories: ["hobby"], presence: "offline", schedule: [[6, 10, 18], [0, 10, 18]] },
  { slug: "hinata", name: "ひなた", catch: "明るく元気に、楽しい時間を", intro: "明るさが取り柄です！ちょっと元気が欲しいとき、笑いたいときに話しかけてください。最近は料理にハマっています。", topics: "雑談、料理、旅行、おすすめのお店", hours: "不定期（オンライン時にお気軽に）", price: 300, categories: ["chat"], presence: "online", schedule: [[5, 18, 23], [6, 18, 23]] },
  { slug: "riko", name: "りこ", catch: "読書と映画の感想を語り合いたい", intro: "年間100冊ほど本を読みます。映画も好きです。最近読んだ本や観た映画について、感想をゆっくり語り合いましょう。", topics: "読書、映画、ドラマ", hours: "平日 20:00〜23:00", price: 220, categories: ["hobby", "chat"], presence: "offline", schedule: [[1, 20, 23], [3, 20, 23]] },
  { slug: "mei", name: "めい", catch: "仕事終わりの一息にどうぞ", intro: "看護師として働いています。お仕事で疲れた日、ちょっと愚痴をこぼしたい日に。お互い頑張っている人同士、ゆるくお話ししましょう。", topics: "仕事の悩み、愚痴聞き、雑談", hours: "シフト制のため不定期", price: 280, categories: ["work", "listener"], presence: "offline", schedule: [[2, 20, 23], [5, 20, 23]] },
  { slug: "kaede", name: "かえで", catch: "子育てや家族のこと、話しませんか", intro: "二児の母です。子育ての大変さも楽しさも経験してきました。家族のこと、毎日のこと、気軽にお話しください。", topics: "子育て、家族、日常の雑談", hours: "平日 10:00〜15:00", price: 260, categories: ["relationships", "chat"], presence: "offline", schedule: [[1, 10, 15], [2, 10, 15], [3, 10, 15], [4, 10, 15], [5, 10, 15]] },
  { slug: "yuna", name: "ゆうな", catch: "語学学習の相談・英会話の練習相手に", intro: "海外在住経験があります。英語学習の進め方の相談や、日本語と英語を混ぜたゆるい会話練習の相手をします。", topics: "語学学習、英会話練習、海外生活", hours: "平日 18:00〜21:00", price: 450, categories: ["other", "hobby"], presence: "offline", schedule: [[1, 18, 21], [3, 18, 21], [5, 18, 21]] },
];

const CUSTOMER_NAMES = ["たろう", "はなこ", "ゆうき", "なつみ", "けんた", "あやか", "しょう", "まなみ"];
const REVIEW_TEXTS = [
  "話しやすくて、あっという間の時間でした。また話したいです。",
  "最後まで丁寧に聞いてくださって気持ちが軽くなりました。",
  "とても楽しかったです！またお願いします。",
  "落ち着いた雰囲気で安心して話せました。",
  "的確なアドバイスをもらえて助かりました。",
  "初めての利用で緊張しましたが、優しく話してくれました。",
  null,
];

// Deterministic PRNG so the demo looks the same on every machine.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

async function createUser(q: Queryable, email: string, nickname: string, password: string | null): Promise<string> {
  const hash = password ? await hashPassword(password) : null;
  const rows = await q.query<{ id: string }>(
    `insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data)
     values ($1, $2, now(), jsonb_build_object('nickname', $3::text)) returning id`,
    [email, hash, nickname],
  );
  const id = rows[0]!.id;
  await q.query(
    `update public.profiles set is_demo = true, terms_accepted_at = now(), age_confirmed_at = now(), date_of_birth = '1995-04-01',
            avatar_url = '/demo/avatar-user.svg' where id = $1`,
    [id],
  );
  return id;
}

export async function seedDemoData(db: Db): Promise<void> {
  const settings = DEFAULT_SETTINGS;
  const rand = rng(20261129);
  const now = Date.now();

  await db.tx(async (q) => {
    const marker = await q.query("select 1 from public.demo_meta where key = 'seeded'");
    if (marker.length > 0) return;

    const categories = new Map(
      (await q.query<{ id: string; slug: string }>("select id, slug from public.categories")).map((c) => [c.slug, c.id]),
    );

    // --- Accounts --------------------------------------------------------------------------
    const customerId = await createUser(q, DEMO_ACCOUNTS.customer, "デモ購入者", DEMO_PASSWORD);
    const adminId = await createUser(q, DEMO_ACCOUNTS.admin, "デモ管理者", DEMO_PASSWORD);
    const moderatorId = await createUser(q, DEMO_ACCOUNTS.moderator, "デモ運営スタッフ", DEMO_PASSWORD);
    const botId = await createUser(q, DEMO_BOT_EMAIL, "デモ購入者（自動応答）", null);
    await q.query("insert into public.user_roles (user_id, role) values ($1, 'admin'), ($2, 'moderator')", [adminId, moderatorId]);
    const customers = [customerId];
    for (const [i, n] of CUSTOMER_NAMES.entries()) customers.push(await createUser(q, `demo-customer${i + 1}@example.com`, n, null));
    void botId;

    // --- Creators ---------------------------------------------------------------------------
    const creatorIds: { id: string; userId: string; price: number; slug: string }[] = [];
    for (const [index, c] of CREATORS.entries()) {
      const email = c.slug === "mii" ? DEMO_ACCOUNTS.creator : `${c.slug}@example.com`;
      const userId = await createUser(q, email, c.name, c.slug === "mii" ? DEMO_PASSWORD : null);
      await q.query("insert into public.user_roles (user_id, role) values ($1, 'creator')", [userId]);
      const createdAt = new Date(now - (90 - index * 6) * 86400000).toISOString();
      const rows = await q.query<{ id: string }>(
        `insert into public.creator_profiles (user_id, slug, display_name, catchphrase, introduction, topics, available_hours_note, notes,
            price_per_minute, status, approved_at, accepts_reservations, is_demo, created_at, last_active_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'approved', $10::timestamptz, true, true, $10::timestamptz, now())
         returning id`,
        [
          userId,
          c.slug,
          c.name,
          c.catch,
          c.intro,
          c.topics,
          c.hours,
          "【デモ】このプロフィールは架空のサンプルです。外部SNSや連絡先の交換はお断りしています。",
          c.price,
          createdAt,
        ],
      );
      const creatorId = rows[0]!.id;
      creatorIds.push({ id: creatorId, userId, price: c.price, slug: c.slug });
      for (const slug of c.categories) {
        await q.query("insert into public.creator_categories (creator_id, category_id) values ($1, $2)", [creatorId, categories.get(slug)!]);
      }
      for (let n = 1; n <= 3; n++) {
        await q.query(
          `insert into public.creator_images (creator_id, storage_path, url, width, height, sort_order)
           values ($1, $2, $3, 440, 560, $4)`,
          [creatorId, `demo-static/${c.slug}-${n}.svg`, `/demo/creators/${c.slug}-${n}.svg`, n - 1],
        );
      }
      for (const [dow, s, e] of c.schedule) {
        await q.query(
          "insert into public.creator_schedules (creator_id, kind, day_of_week, start_minute, end_minute) values ($1, 'weekly', $2, $3, $4)",
          [creatorId, dow, s * 60, Math.min(e * 60, 1440)],
        );
      }
      // mii is driven by a real browser when someone logs in as her; until then the autopilot answers.
      const heartbeat = c.presence === "offline" ? null : AUTOPILOT_HEARTBEAT;
      await q.query("insert into public.creator_status (creator_id, status, last_heartbeat_at) values ($1, $2, $3::timestamptz)", [
        creatorId,
        c.presence,
        heartbeat,
      ]);
      await q.query(
        "insert into public.verifications (creator_id, user_id, status, identity_status, age_verified, profile_review_status, provider, verified_at) values ($1, $2, 'verified', 'verified', true, 'approved', 'demo', now())",
        [creatorId, userId],
      );
      await q.query(
        `insert into public.identity_verifications (user_id, status, document_type, date_of_birth, reviewed_at, images_purged_at)
         values ($1, 'approved', 'external', '1995-04-01', now(), now())`,
        [userId],
      );
      await q.query("update public.profiles set identity_verified_at = now() where id = $1", [userId]);
      await q.query(
        `insert into public.connected_accounts (creator_id, provider, mode, provider_account_id, charges_enabled, payouts_enabled, details_submitted)
         values ($1, 'demo', 'demo', $2, true, true, true)`,
        [creatorId, `demo_acct_${c.slug}`],
      );
    }

    // --- Completed calls, payments, earnings, ledger, reviews ----------------------------------
    for (const [ci, creator] of creatorIds.entries()) {
      const callCount = creator.slug === "mii" ? 14 : 3 + Math.floor(rand() * 10);
      for (let k = 0; k < callCount; k++) {
        const customer = creator.slug === "mii" && k < 3 ? customerId : customers[1 + Math.floor(rand() * (customers.length - 1))]!;
        const daysAgo = Math.floor(rand() * 55) + (k === 0 ? 0 : 1);
        const start = new Date(now - daysAgo * 86400000 - Math.floor(rand() * 8) * 3600000);
        const maxMinutes = [20, 30, 45, 60][Math.floor(rand() * 4)]!;
        const seconds = Math.floor(rand() * (maxMinutes * 60 - 120)) + 90;
        await insertCompletedCall(q, {
          customerId: customer,
          creator,
          start,
          seconds,
          maxMinutes,
          review: rand() < 0.7 ? { rating: rand() < 0.75 ? 5 : rand() < 0.6 ? 4 : 3, body: REVIEW_TEXTS[Math.floor(rand() * REVIEW_TEXTS.length)] ?? null } : null,
          settings,
          now,
        });
      }
      void ci;
    }

    // Demo payouts for earnings that were already "available": settle them as paid for older ones.
    for (const creator of creatorIds) {
      const avail = await q.query<{ id: string; net_amount: number; available_at: Date }>(
        "select id, net_amount, available_at from public.earnings where creator_id = $1 and status = 'available' and available_at < now() - interval '7 days' order by created_at",
        [creator.id],
      );
      const total = avail.reduce((s, e) => s + e.net_amount, 0);
      if (total < settings.minPayoutAmount) continue;
      const payoutId = randomUUID();
      const accountRow = (await q.query<{ id: string }>("select id from public.connected_accounts where creator_id = $1", [creator.id]))[0]!.id;
      await q.query(
        `insert into public.payouts (id, creator_id, connected_account_id, provider_payout_id, amount, status, mode, arrival_date, idempotency_key, created_at)
         values ($1, $2, $3, $4, $5, 'paid', 'demo', $6::date, $7, now() - interval '5 days')`,
        [payoutId, creator.id, accountRow, `demo_po_${payoutId.slice(0, 8)}`, total, jstDateString(new Date(now - 3 * 86400000)), `seed-payout:${payoutId}`],
      );
      for (const e of avail) {
        await q.query("update public.earnings set status = 'paid', paid_at = now() - interval '3 days', payout_id = $2 where id = $1", [e.id, payoutId]);
      }
      await ledgerMove(q, creator.id, "available", "processing", total, "payout_started", `seed-po-start:${payoutId}`, { payoutId });
      await ledgerMove(q, creator.id, "processing", "paid", total, "payout_paid", `seed-po-paid:${payoutId}`, { payoutId });
    }

    // Ratings / counters from the inserted rows (never invented numbers).
    await q.query(
      `update public.creator_profiles c set
         rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.reviews r where r.creator_id = c.id and r.status = 'published'), 0),
         rating_count = (select count(*) from public.reviews r where r.creator_id = c.id and r.status = 'published'),
         call_count = (select count(*) from public.call_sessions s where s.creator_id = c.id and s.status = 'completed' and s.final_amount > 0),
         total_call_seconds = (select coalesce(sum(billable_seconds), 0) from public.call_sessions s where s.creator_id = c.id and s.status = 'completed')`,
    );

    // --- Reservations -----------------------------------------------------------------------
    const mii = creatorIds.find((c) => c.slug === "mii")!;
    const sakura = creatorIds.find((c) => c.slug === "sakura")!;
    const tomorrow = jstDateString(new Date(now + 86400000));
    const in3 = jstDateString(new Date(now + 3 * 86400000));
    const rsv = [
      { creator: mii, customer: customers[2]!, date: tomorrow, hour: 21, minutes: 30, status: "confirmed" },
      { creator: mii, customer: customers[3]!, date: in3, hour: 22, minutes: 15, status: "pending" },
      { creator: sakura, customer: customerId, date: in3, hour: 20, minutes: 30, status: "confirmed" },
    ];
    for (const r of rsv) {
      const start = new Date(`${r.date}T${String(r.hour).padStart(2, "0")}:00:00+09:00`);
      const end = new Date(start.getTime() + r.minutes * 60000);
      await q.query(
        `insert into public.reservations (customer_id, creator_id, creator_user_id, start_at, end_at, duration_minutes, price_per_minute, fee_rate_bps, status, message, is_demo)
         values ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9, $10, true)`,
        [r.customer, r.creator.id, r.creator.userId, start.toISOString(), end.toISOString(), r.minutes, r.creator.price, settings.feeRateBps, r.status, "【デモ】サンプル予約です"],
      );
    }

    // --- Notifications / favorites -------------------------------------------------------------
    await q.query("insert into public.favorites (user_id, creator_id) values ($1, $2), ($1, $3)", [customerId, mii.id, sakura.id]);
    await q.query("update public.creator_profiles set favorite_count = (select count(*) from public.favorites f where f.creator_id = creator_profiles.id)");
    await q.query(
      `insert into public.notifications (user_id, type, title, body, link) values
        ($1, 'announcement', '【デモ】TalkRoom デモ環境へようこそ', 'このサイトはデモモードで動作しています。決済・通話・報酬はすべて疑似処理です。', '/how-it-works'),
        ($2, 'reservation_requested', '新しい予約申請があります', '【デモ】サンプル予約申請です', '/creator/reservations')`,
      [customerId, mii.userId],
    );
    await q.query("insert into public.demo_meta (key, value) values ('seeded', now()::text)");
  });
}

async function ledgerMove(
  q: Queryable,
  creatorId: string,
  from: string,
  to: string,
  amount: number,
  entryType: string,
  key: string,
  refs: { earningId?: string; payoutId?: string },
): Promise<void> {
  if (amount <= 0) return;
  const group = randomUUID();
  for (const [i, [bucket, value]] of ([[from, -amount], [to, amount]] as const).entries()) {
    await q.query(
      `insert into public.ledger_entries (creator_id, group_id, bucket, amount, entry_type, earning_id, payout_id, mode, idempotency_key)
       values ($1, $2, $3, $4, $5, $6, $7, 'demo', $8)`,
      [creatorId, group, bucket, value, entryType, refs.earningId ?? null, refs.payoutId ?? null, i === 0 ? key : `${key}#1`],
    );
  }
}

async function insertCompletedCall(
  q: Queryable,
  p: {
    customerId: string;
    creator: { id: string; userId: string; price: number };
    start: Date;
    seconds: number;
    maxMinutes: number;
    review: { rating: number; body: string | null } | null;
    settings: typeof DEFAULT_SETTINGS;
    now: number;
  },
): Promise<void> {
  const s = p.settings;
  const charge = computeCallCharge(p.seconds, p.creator.price, p.maxMinutes);
  const split = splitRevenue(charge.amount, { feeRateBps: s.feeRateBps, rounding: s.feeRounding, paymentFeeBearer: s.paymentFeeBearer, paymentFeeRateBps: s.paymentFeeRateBps });
  const end = new Date(p.start.getTime() + p.seconds * 1000);
  const request = (
    await q.query<{ id: string }>(
      `insert into public.call_requests (customer_id, creator_id, kind, requested_max_minutes, utm_source, created_at)
       values ($1, $2, 'instant', $3, $4, $5::timestamptz) returning id`,
      [p.customerId, p.creator.id, p.maxMinutes, ["youtube", "x", "instagram", null][Math.floor((p.seconds % 40) / 10)] ?? null, p.start.toISOString()],
    )
  )[0]!.id;
  const session = (
    await q.query<{ id: string }>(
      `insert into public.call_sessions (request_id, customer_id, creator_id, creator_user_id, status, price_per_minute, max_minutes,
          authorized_amount, fee_rate_bps, fee_rounding, payment_fee_bearer, payment_fee_rate_bps, hold_days, room_name,
          accepted_at, started_at, ended_at, end_reason, billable_seconds, billed_minutes, final_amount, platform_fee, creator_earning,
          is_demo, created_at)
       values ($1, $2, $3, $4, 'completed', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::timestamptz, $14::timestamptz, $15::timestamptz,
               'customer_ended', $16, $17, $18, $19, $20, true, $14::timestamptz) returning id`,
      [
        request,
        p.customerId,
        p.creator.id,
        p.creator.userId,
        p.creator.price,
        p.maxMinutes,
        authorizationAmount(p.creator.price, p.maxMinutes),
        s.feeRateBps,
        s.feeRounding,
        s.paymentFeeBearer,
        s.paymentFeeRateBps,
        s.payoutHoldDays,
        `tr_seed_${randomUUID().slice(0, 8)}`,
        p.start.toISOString(),
        end.toISOString(),
        charge.connectedSeconds,
        charge.billedMinutes,
        charge.amount,
        split.platformFee,
        split.creatorNet,
      ],
    )
  )[0]!.id;
  await q.query(
    "insert into public.call_connection_intervals (session_id, started_at, ended_at) values ($1, $2::timestamptz, $3::timestamptz)",
    [session, p.start.toISOString(), end.toISOString()],
  );
  const payment = (
    await q.query<{ id: string }>(
      `insert into public.payments (call_session_id, customer_id, creator_id, provider, mode, provider_intent_id, provider_charge_id, status,
          authorized_amount, captured_amount, application_fee_amount, receipt_number, authorized_at, captured_at, created_at)
       values ($1, $2, $3, 'demo', 'demo', $4, $5, 'captured', $6, $7, $8, $9, $10::timestamptz, $11::timestamptz, $10::timestamptz) returning id`,
      [
        session,
        p.customerId,
        p.creator.id,
        `demo_pi_seed_${session.slice(0, 8)}`,
        `demo_ch_seed_${session.slice(0, 8)}`,
        authorizationAmount(p.creator.price, p.maxMinutes),
        charge.amount,
        split.applicationFee,
        `TR-${jstDateString(end).replace(/-/g, "")}-${session.slice(0, 8).toUpperCase()}`,
        p.start.toISOString(),
        end.toISOString(),
      ],
    )
  )[0]!.id;
  const until = holdUntil(end, s.payoutHoldDays);
  const released = until.getTime() <= p.now;
  const earning = (
    await q.query<{ id: string }>(
      `insert into public.earnings (creator_id, call_session_id, payment_id, gross_amount, platform_fee, payment_fee, net_amount, status, hold_until, available_at, mode, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10::timestamptz, 'demo', $11::timestamptz) returning id`,
      [p.creator.id, session, payment, charge.amount, split.platformFee, split.paymentFee, split.creatorNet, released ? "available" : "held", until.toISOString(), released ? until.toISOString() : null, end.toISOString()],
    )
  )[0]!.id;
  await q.query(
    `insert into public.ledger_entries (creator_id, group_id, bucket, amount, entry_type, earning_id, mode, idempotency_key)
     values ($1, $2, 'pending', $3, 'earning_accrued', $4, 'demo', $5)`,
    [p.creator.id, randomUUID(), split.creatorNet, earning, `accrue:${session}`],
  );
  await ledgerMove(q, p.creator.id, "pending", "held", split.creatorNet, "payment_confirmed", `confirm:${earning}`, { earningId: earning });
  if (released) await ledgerMove(q, p.creator.id, "held", "available", split.creatorNet, "hold_released", `release:${earning}`, { earningId: earning });
  if (p.review) {
    await q.query(
      "insert into public.reviews (call_session_id, customer_id, creator_id, rating, body, is_demo, created_at) values ($1, $2, $3, $4, $5, true, $6::timestamptz)",
      [session, p.customerId, p.creator.id, p.review.rating, p.review.body, new Date(end.getTime() + 600000).toISOString()],
    );
  }
}
