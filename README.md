# TalkRoom

ブラウザだけで「話したい人」と1分単位で音声通話できるサービス（Next.js 16 + Supabase）。

- 会員：出品者をさがす・通話（LiveKit）・予約・決済（Stripe、カードの保存/削除）・レビュー・本人確認・通報/ブロック・異議申し立て
- 出品者：プロフィール/写真・受付状況・スケジュール・本人確認書類の提出・受取口座（Stripe Connect）・売上・出金
- 運営：KPI・対応が必要な項目・本人確認の審査・出品者審査・ユーザー/通報対応・通話の詳細と強制終了・返金/チャージバック・出金・各種設定（MFA 必須）

## セットアップ

```bash
npm install
cp .env.example .env.local   # 値を記入（下記）
npm run db:migrate            # supabase/migrations/*.sql と seed.sql を適用
npm run build && npm start    # http://localhost:3000
```

`npm run dev` も使えますが、メモリ 4GB 程度のマシンでは初回コンパイルが非常に遅くなります。

### 環境変数（`.env.local`）

| 変数 | 内容 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API Keys の URL と publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key（サーバー専用。ブラウザに出さない） |
| `DATABASE_URL` | Connect → Transaction pooler（ポート 6543）。パスワードは URL エンコード（`!`→`%21`, `?`→`%3F`） |
| `MIGRATION_DATABASE_URL` | Session pooler（ポート 5432）。マイグレーション用 |
| `DEMO_MODE` | `false` で Supabase を使用。`true` で架空データの組み込み DB（PGlite）デモ |
| `AUTH_REQUIRE_EMAIL_CONFIRMATION` | 未設定/`false`（テスト期間中）：登録時に確認メールを送らず、確認済みのアカウントを作成してログイン画面へ移動。`true`：確認メールのリンクを開くまでログイン不可 |

Stripe / LiveKit / Resend のキーが未設定の場合、決済・通話・独自メール送信は「未設定」として安全に無効化されます（有効化の手順は下記「通話・決済・報酬・本人確認を有効にする」）。

### 最初の管理者

```bash
# 先にサイトで会員登録してから
npm run user:role -- you@example.com admin
```

管理画面（`/admin`）は Supabase MFA（TOTP 認証アプリ）での二段階認証が必須です。初回アクセス時に `/admin/mfa` で登録します。

## Supabase ダッシュボードで必要な設定

1. **Authentication → URL Configuration**
   - Site URL：本番の URL（ローカルは `http://localhost:3000`）
   - Redirect URLs：`<Site URL>/auth/callback` と `<Site URL>/auth/confirm` を追加
2. **Authentication → Emails → SMTP Settings**：独自 SMTP（Resend など）を設定してください。
   Supabase 標準のメール送信は 1 時間あたりの送信数が非常に少なく、本番の会員登録・パスワード再設定には足りません。
   テスト期間中（`AUTH_REQUIRE_EMAIL_CONFIRMATION` 未設定）は会員登録でメールを送らないため、メールを使うのはパスワード再設定だけです。
3. **Authentication → Emails → Templates**：日本語テンプレートを用意しています。
   - Confirm signup → `supabase/templates/confirmation.html`
   - Reset password → `supabase/templates/recovery.html`

   どちらも `/auth/confirm`（token hash 方式）を使うため、登録時と別の端末・ブラウザでメールを開いても確認できます。
4. **Authentication → Providers → Google**（任意）：有効にするとログイン/登録画面に Google ボタンが自動で表示されます。

## 通話・決済・報酬・本人確認を有効にする（Stripe / LiveKit）

音声通話は LiveKit、カード決済・報酬の送金・出品者の本人確認は Stripe（Connect）で動作します。キーが未設定の間、これらは「未設定」と表示され、申し込みは 503 で安全に止まります。

**Stripe（テストモードのキーで可）**

- `.env.local`：`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` / `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_CONNECT_WEBHOOK_SECRET`（4つとも必須）
- Connect：日本・Express アカウントで有効化（手数料と損失はプラットフォーム負担）
- Webhook（URL はどちらも `<APP_URL>/api/webhooks/stripe`）
  - 「あなたのアカウント」：`payment_intent.amount_capturable_updated` / `payment_intent.succeeded` / `payment_intent.payment_failed` / `payment_intent.canceled` / `refund.created` / `refund.updated` / `refund.failed` / `charge.dispute.created` / `charge.dispute.updated` / `charge.dispute.closed` → 署名シークレットを `STRIPE_WEBHOOK_SECRET`
  - 「連結アカウント」：`account.updated` / `payout.paid` / `payout.failed` / `payout.canceled` → 署名シークレットを `STRIPE_CONNECT_WEBHOOK_SECRET`
- ローカル確認：`stripe listen --forward-to localhost:3000/api/webhooks/stripe --forward-connect-to localhost:3000/api/webhooks/stripe`（表示されるシークレットを両方の変数に設定）

**開発中（Stripe 連携前）のテスト決済**

- `PAYMENTS_MODE=mock` を設定すると、本物のデータベースのまま決済だけを疑似処理にします。通話の申し込み画面で「支払いを承認して呼び出す」を押すと支払い済みとして扱われ、すぐに出品者を呼び出します（カード入力なし・実際の請求なし）。出品者の受取口座の登録も不要で、報酬の振込は行われません。
- 記録はモード `demo` で保存され、Stripe 連携後のテスト・本番の集計や振込には含まれません。管理画面の「サービスの接続状況」には「テスト決済」と表示されます。
- 本番の決済を始めるときは `PAYMENTS_MODE` を削除し、上の Stripe の4項目を設定してください。

**LiveKit Cloud**

- `.env.local`：`LIVEKIT_URL`（`wss://<project>.livekit.cloud`。`NEXT_PUBLIC_LIVEKIT_URL` でも可）/ `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`
- Webhook：`<APP_URL>/api/webhooks/livekit`（公開 URL が必要。ローカルはトンネルを使用）

自前のサーバーで動かす場合は、オープンソースの LiveKit サーバーも利用できます（ローカル確認は `livekit-server --dev` を起動し、`NEXT_PUBLIC_LIVEKIT_URL=ws://localhost:7880` / `LIVEKIT_API_KEY=devkey` / `LIVEKIT_API_SECRET=secret`）。

**定期実行**

通話のタイムアウト、決済の再試行、予約のリマインダー、報酬の確定・出金、本人確認画像の削除などは、`next start` のサーバー内で自動的に実行されます（整合処理は毎分、出金は12時間ごと。外部の cron は不要）。複数台で動かしても、データベースの排他制御により重複して実行されることはありません。実行状況は管理画面の「定期ジョブ」で確認できます。

Vercel などのサーバーレス環境ではサーバー内の定期実行が止まるため、次のように動きます。

- 整合処理（`/api/jobs/reconcile`）：サイトへのアクセス（API）があるたびに、最後の実行から1分以上たっていれば応答後に実行されます。
- `vercel.json` の Vercel Cron が、整合処理と出金（`/api/jobs/payouts`）を毎日 3:00 / 3:30（日本時間）に実行します。Vercel の環境変数に `CRON_SECRET` を設定してください（Vercel Cron はこの値を `Authorization: Bearer` で送ります）。無料プランでは Cron は1日1回までです。より頻繁に実行したい場合は、外部の cron サービスから同じ URL を `Authorization: Bearer <CRON_SECRET>` 付きで呼び出してください。
- `vercel.json` で関数のリージョンを東京（`hnd1`）にしています。Supabase のプロジェクトと同じ地域に置くと、ページの表示が速くなります。
- サーバーレス環境では、20秒以上応答のないデータベースのクエリを失敗させ、接続をつなぎ直します（凍結中に切れた接続でリクエストが止まり続けるのを防ぐため。ログに `[db] no answer from the database` と出ます）。秒数は `DATABASE_QUERY_TIMEOUT_MS` で変更できます。

キーを設定したらサーバーを再起動してください（接続状況は管理画面のダッシュボードに表示されます）。

## テスト用アカウント

動作確認用に、架空のプロフィールとイラストのアイコンを持つ10個のアカウントを作成できます（パスワードはすべて `password`）。先に `npm run db:migrate` を実行してください。

```bash
npm run test-accounts               # 作成（もう一度実行するとプロフィールと画像を更新）
npm run test-accounts -- --remove   # 削除
```

| アカウント | 内容 |
| --- | --- |
| test1〜test5@gmail.com | 出品者（本人確認済み・公開中）。Stripe / LiveKit と受取口座の設定後にオンラインにできます |
| test6@gmail.com | 出品者の申請者（プロフィールと本人確認書類が審査待ち。書類は「SAMPLE」と入った見本画像） |
| test7〜test9@gmail.com | 一般会員（購入者） |
| test10@gmail.com | 管理者（初回ログイン時に `/admin/mfa` で認証アプリの登録が必要） |

- 出品者のプロフィールの注意事項には「【テスト】」と表示されます。通話・決済・レビューの記録は作成しません（実際にテスト通話をすると記録されます）。
- `@gmail.com` のアドレスは実在する第三者のものです。メール送信（Resend など）を設定すると、その人に届きます。メールを有効にする前に削除してください。
- 一般公開の前に必ず削除してください。通話・決済・通報・管理操作の記録があるアカウントは、記録を残すため削除せず「退会済み」にします。

## 本人確認

管理画面の「サービス設定 → 本人確認」で方法を選べます。

| 方法 | 内容 |
| --- | --- |
| 本人確認書類を運営が審査する（既定） | 会員が書類と顔写真を提出し、運営が「本人確認」画面で承認・否認します。Stripe は報酬の受取口座の登録にのみ使います |
| Stripe の本人確認のみ | Stripe Connect の手続きの結果を本人確認として扱います |
| 書類の審査と Stripe の両方 | 両方が完了した出品者のみ受付できます |

- 画像は非公開の Storage バケット（`identity-documents`）に保存され、閲覧できるのは MFA でログインした運営スタッフのみです（閲覧はすべて監査ログに記録）。
- 審査の完了後、設定した日数（既定7日）で自動的に削除されます。退会時は直ちに削除されます。
- マイナンバーカードの裏面は受け付けません。
- 「購入者にも本人確認を求める」をオンにすると、未確認の会員は通話・予約の申し込みができなくなります。

## データベース

- マイグレーション：`supabase/migrations/`（適用履歴は `supabase_migrations.schema_migrations`。Supabase CLI と互換）
- 状態確認：`npm run db:status`
- 書き込みはすべてサーバー経由（RLS は「読み取りのみ許可」、anon/authenticated の書き込み権限は剥奪済み）
- Storage：`avatars`（アイコン, 2MB）・`creator-images`（出品者写真, 5MB）・`identity-documents`（本人確認書類, 非公開）。アップロード画像はサーバーで検証・WebP 再エンコードし、EXIF（位置情報など）を削除してから保存します。

## 開発

```bash
npm run typecheck
npm test          # 単体テスト + 組み込み DB を使った結合テスト
```
