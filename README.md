# TalkRoom

ブラウザだけで「話したい人」と1分単位で音声通話できるサービス（Next.js 16 + Supabase）。

- 会員：出品者をさがす・通話（LiveKit）・予約・決済（Stripe）・レビュー・通報/ブロック
- 出品者：プロフィール/写真・受付状況・スケジュール・本人確認（Stripe Connect）・売上
- 運営：KPI・出品者審査・ユーザー/通報対応・返金・各種設定（MFA 必須）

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

Stripe / LiveKit / Resend のキーが未設定の場合、決済・通話・独自メール送信は「未設定」として安全に無効化されます。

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

## データベース

- マイグレーション：`supabase/migrations/`（適用履歴は `supabase_migrations.schema_migrations`。Supabase CLI と互換）
- 状態確認：`npm run db:status`
- 書き込みはすべてサーバー経由（RLS は「読み取りのみ許可」、anon/authenticated の書き込み権限は剥奪済み）
- Storage：`avatars`（アイコン, 2MB）・`creator-images`（出品者写真, 5MB）。アップロード画像はサーバーで検証・WebP 再エンコードし、EXIF（位置情報など）を削除してから保存します。

## 開発

```bash
npm run typecheck
npm test          # 単体テスト + 組み込み DB を使った結合テスト
```
