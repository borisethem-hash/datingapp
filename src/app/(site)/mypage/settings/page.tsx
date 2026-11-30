import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ChevronRight, KeyRound, Mail, ShieldBan, UserRound } from "lucide-react";
import { PageContainer, PageTitle } from "@/components/common/page";
import { AvatarUploader } from "@/components/mypage/avatar-uploader";
import { requirePageUser } from "@/server/auth/session";
import { getOwnProfile } from "@/server/services/users";
import { listBlocks } from "@/server/services/blocks";
import { BlockList, DeleteAccount, PasswordForm, ProfileForm } from "./settings-forms";

export const metadata: Metadata = { title: "プロフィール・設定", robots: { index: false } };

function Section({ icon: Icon, title, description, children }: { icon: typeof UserRound; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border/80 bg-white p-5 shadow-card md:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-primary">
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export default async function SettingsPage() {
  const user = await requirePageUser("/mypage/settings");
  const [profile, blocks] = await Promise.all([getOwnProfile(user.id), listBlocks(user.id)]);
  return (
    <PageContainer narrow>
      <PageTitle title="プロフィール・設定" back="/mypage" />
      <div className="grid gap-5">
        <Section icon={UserRound} title="プロフィール" description="アイコンとニックネームは通話相手に表示されます。">
          <AvatarUploader name={user.nickname} initialUrl={user.avatarUrl} />
          <hr className="my-6 border-border" />
          <ProfileForm nickname={profile?.nickname ?? user.nickname} bio={profile?.bio ?? null} />
        </Section>

        <Section icon={Mail} title="ログイン情報">
          <dl className="grid gap-1 rounded-xl bg-secondary p-4 text-sm">
            <dt className="text-xs text-muted-foreground">メールアドレス（相手には公開されません）</dt>
            <dd className="font-medium break-all">{user.email ?? "未登録"}</dd>
          </dl>
        </Section>

        <Section icon={KeyRound} title="パスワードの変更" description="変更すると、この端末以外からは自動でログアウトされます。">
          <PasswordForm />
          <p className="mt-3 text-xs text-muted-foreground">
            Googleで登録した方や、現在のパスワードがわからない方は
            <Link href="/forgot-password" className="mx-0.5 font-medium text-primary hover:underline">
              パスワード再設定
            </Link>
            から設定できます。
          </p>
        </Section>

        <Link
          href="/mypage/notifications"
          className="flex items-center gap-3 rounded-2xl border border-border/80 bg-white p-5 shadow-card transition hover:shadow-lift"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-primary">
            <Bell className="size-[18px]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-heading text-lg font-bold">通知設定</span>
            <span className="block text-sm text-muted-foreground">メール・プッシュ通知を受け取る項目を選べます</span>
          </span>
          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Link>

        <Section icon={ShieldBan} title="ブロック中のユーザー" description="ブロックした相手とは通話・予約ができなくなります。">
          <BlockList items={blocks} />
        </Section>

        <section className="rounded-2xl border border-destructive/20 bg-danger-soft/50 p-5 md:p-6">
          <h2 className="text-lg">退会</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">
            未払いの報酬がある出品者の方は、支払い完了後に退会できます。
          </p>
          <DeleteAccount />
        </section>
      </div>
    </PageContainer>
  );
}
