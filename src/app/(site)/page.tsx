import Link from "next/link";
import { ArrowRight, BadgeCheck, CreditCard, Globe, Lock, PhoneOff, Search, ShieldCheck, Smartphone, Timer, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreatorGrid } from "@/components/creators/creator-card";
import { OnlineRail } from "@/components/creators/online-rail";
import { SectionTitle } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { getCurrentUser } from "@/server/auth/session";
import { listCategories, listNewCreators, listOnlineCreators, listPopularCreators } from "@/server/services/creators";
import { getSettings } from "@/server/services/settings";
import { categoryIcon } from "@/lib/categories";

export default async function HomePage() {
  const user = await getCurrentUser();
  const viewer = user?.id ?? null;
  const [settings, online, popular, fresh, categories] = await Promise.all([
    getSettings(),
    listOnlineCreators(12, viewer),
    listPopularCreators(8, viewer),
    listNewCreators(4, viewer),
    listCategories(),
  ]);

  return (
    <>
      {/* Hero */}
      <section className="border-b bg-brand-soft">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:grid-cols-[1.2fr_1fr] md:items-center md:py-12">
          <div>
            <h1 className="text-2xl leading-snug font-bold md:text-3xl">{settings.tagline}</h1>
            <p className="mt-3 text-sm text-muted-foreground md:text-base">
              電話番号の交換は不要。アプリのインストールもいりません。
              <br className="hidden sm:inline" />
              スマートフォンのブラウザから、1分単位で気軽に音声通話できます。
            </p>
            <ul className="mt-4 flex flex-wrap gap-2 text-xs">
              {[
                { icon: PhoneOff, label: "電話番号不要" },
                { icon: Timer, label: "1分から利用可能" },
                { icon: Smartphone, label: "ブラウザだけで通話" },
              ].map(({ icon: Icon, label }) => (
                <li key={label} className="inline-flex items-center gap-1 rounded-full border bg-white px-3 py-1 font-medium">
                  <Icon className="size-3.5 text-primary" aria-hidden />
                  {label}
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/creators">
                  <Search aria-hidden />
                  出品者を探す
                </Link>
              </Button>
              {!user && (
                <Button asChild size="lg" variant="outline">
                  <Link href="/register">無料会員登録</Link>
                </Button>
              )}
            </div>
          </div>
          <div className="hidden rounded-xl border bg-white p-5 text-sm md:block">
            <p className="font-bold">料金のしくみ</p>
            <dl className="mt-3 space-y-2 text-muted-foreground">
              <div className="flex justify-between gap-4">
                <dt>料金</dt>
                <dd className="text-foreground">出品者ごとの1分あたりの料金</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>課金</dt>
                <dd className="text-foreground">双方がつながってから。1分未満は切り上げ</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>上限</dt>
                <dd className="text-foreground">事前に選んだ最大通話時間まで</dd>
              </div>
            </dl>
            <p className="mt-3 rounded-md bg-secondary p-3 text-xs">
              例：300円/分で10分25秒通話 → 11分ぶん <strong className="text-foreground">3,300円</strong>
            </p>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-10 px-4 py-8">
        <section aria-labelledby="online-title">
          <SectionTitle
            id="online-title"
            action={
              <Link href="/creators?online=1" className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                すべて見る <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          >
            今すぐ話せる人
          </SectionTitle>
          <OnlineRail initial={online} />
        </section>

        <section aria-labelledby="popular-title">
          <SectionTitle
            id="popular-title"
            action={
              <Link href="/creators?sort=popular" className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                もっと見る <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          >
            人気の出品者
          </SectionTitle>
          {popular.length ? <CreatorGrid items={popular} /> : <EmptyState title="まだ出品者が登録されていません" />}
        </section>

        <section aria-labelledby="new-title">
          <SectionTitle
            id="new-title"
            action={
              <Link href="/creators?sort=new" className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                もっと見る <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          >
            新しく登録された出品者
          </SectionTitle>
          {fresh.length ? <CreatorGrid items={fresh} /> : <EmptyState title="新しい出品者はまだいません" />}
        </section>

        <section aria-labelledby="cat-title">
          <SectionTitle id="cat-title">カテゴリーからさがす</SectionTitle>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {categories.map((c) => {
              const Icon = categoryIcon(c.icon);
              return (
                <li key={c.id}>
                  <Link href={`/categories/${c.slug}`} className="flex h-full items-center gap-2 rounded-lg border bg-white p-3 text-sm font-medium hover:border-primary hover:bg-accent">
                    <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                    {c.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="how-title" className="rounded-xl bg-secondary p-5 md:p-8">
          <SectionTitle id="how-title" action={<Link href="/how-it-works" className="text-sm font-medium text-primary">詳しく見る</Link>}>
            ご利用の流れ
          </SectionTitle>
          <ol className="grid gap-3 md:grid-cols-3">
            {[
              { n: 1, title: "話し相手を探す", body: "カテゴリーやキーワードで、話したい出品者を見つけます。" },
              { n: 2, title: "通話を申し込む", body: "最大通話時間を選び、カードの支払承認を行います。実際の通話分だけ請求されます。" },
              { n: 3, title: "ブラウザで通話する", body: "出品者が応答したら、そのままブラウザで通話開始。電話番号は相手に伝わりません。" },
            ].map((s) => (
              <li key={s.n} className="rounded-lg bg-white p-4">
                <p className="text-xs font-bold text-primary">STEP {s.n}</p>
                <p className="mt-1 font-bold">{s.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="safety-title">
          <SectionTitle id="safety-title" action={<Link href="/safety" className="text-sm font-medium text-primary">安心・安全への取り組み</Link>}>
            安心してご利用いただくために
          </SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Lock, title: "個人情報は非公開", body: "電話番号・実名・メールアドレスは相手に表示されません。" },
              { icon: BadgeCheck, title: "出品者は本人確認済み", body: "本人確認と運営の審査を通過した出品者だけが通話を受け付けます。" },
              { icon: CreditCard, title: "安全なカード決済", body: "カード情報は決済代行会社が処理し、当サービスでは保存しません。" },
              { icon: UserX, title: "通報・ブロック", body: "不快な相手はいつでもブロック・通報できます。運営が確認します。" },
            ].map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-lg border bg-white p-4">
                <Icon className="size-6 text-primary" aria-hidden />
                <p className="mt-2 font-bold">{title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col items-start gap-4 rounded-xl border p-5 md:flex-row md:items-center md:p-6">
          <ShieldCheck className="size-10 shrink-0 text-primary" aria-hidden />
          <div className="flex-1">
            <h2 className="text-lg font-bold">出品者として話してみませんか</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              通話料金はご自身で設定でき、報酬は売上の{100 - settings.feeRateBps / 100}%（運営手数料{settings.feeRateBps / 100}%）。YouTubeやSNSのプロフィールにあなた専用のページを載せて集客できます。
              {!settings.publicCreatorSignup && "現在は運営からの招待制で募集しています。"}
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/become-creator">
              <Globe aria-hidden />
              出品者募集について
            </Link>
          </Button>
        </section>
      </div>
    </>
  );
}
