import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ChevronRight, Gavel, KeyRound, Mail, ShieldBan, UserRound } from "lucide-react";
import { PageContainer, PageTitle } from "@/components/common/page";
import { AvatarUploader } from "@/components/mypage/avatar-uploader";
import { requirePageUser } from "@/server/auth/session";
import { getOwnProfile } from "@/server/services/users";
import { listBlocks } from "@/server/services/blocks";
import { getOwnModeration, MODERATION_LABELS } from "@/server/services/reports";
import { dateTimeJa } from "@/lib/format";
import { AppealForm, BlockList, DeleteAccount, EmailForm, PasswordForm, ProfileForm } from "./settings-forms";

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
  const [profile, blocks, moderation] = await Promise.all([getOwnProfile(user.id), listBlocks(user.id), getOwnModeration(user.id)]);
  const contestable = moderation.actions.find((a) => a.action !== "restore" && a.action !== "unhide_profile");
  const appealed = Boolean(contestable && moderation.appeal && (moderation.appeal.status === "open" || moderation.appeal.moderation_action_id === contestable.id));
  return (
    <PageContainer narrow>
      <PageTitle title="プロフィール・設定" back="/mypage" />
      <div className="grid gap-5">
        <Section icon={UserRound} title="プロフィール" description="アイコンとニックネームは通話相手に表示されます。">
          <AvatarUploader name={user.nickname} initialUrl={user.avatarUrl} />
          <hr className="my-6 border-border" />
          <ProfileForm nickname={profile?.nickname ?? user.nickname} bio={profile?.bio ?? null} />
          <p className="mt-4 text-xs text-muted-foreground">
            通話・予約をした出品者に表示されます。
            <Link href={`/members/${user.id}`} className="ml-1 font-medium text-primary hover:underline">
              相手からの見え方を確認する
            </Link>
          </p>
        </Section>

        {moderation.actions.length > 0 && (
          <Section icon={Gavel} title="運営からの措置・異議申し立て" description="アカウントに対して行われた措置の履歴です。">
            <ul className="divide-y divide-border rounded-xl border">
              {moderation.actions.map((a) => (
                <li key={a.id} className="p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-bold">{MODERATION_LABELS[a.action] ?? a.action}</span>
                    <span className="text-xs text-muted-foreground">
                      {dateTimeJa(a.created_at)}
                      {a.expires_at && `（${dateTimeJa(a.expires_at)} まで）`}
                    </span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap">{a.reason}</p>
                </li>
              ))}
            </ul>
            {moderation.appeal && (
              <div className="mt-4 rounded-xl bg-secondary p-4 text-sm">
                <p className="font-bold">
                  異議申し立て：
                  {moderation.appeal.status === "open" ? "確認中です" : moderation.appeal.status === "accepted" ? "認められました" : "認められませんでした"}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{moderation.appeal.body}</p>
                {moderation.appeal.response && <p className="mt-2 whitespace-pre-wrap">運営からの回答：{moderation.appeal.response}</p>}
              </div>
            )}
            {contestable && !appealed && <AppealForm />}
          </Section>
        )}

        <Section icon={Mail} title="ログイン情報">
          <dl className="grid gap-1 rounded-xl bg-secondary p-4 text-sm">
            <dt className="text-xs text-muted-foreground">メールアドレス（相手には公開されません）</dt>
            <dd className="font-medium break-all">{user.email ?? "未登録"}</dd>
          </dl>
          {user.email && <EmailForm />}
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
