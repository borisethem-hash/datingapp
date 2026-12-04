import Link from "next/link";
import { ArrowRight, BadgeCheck, Check, CreditCard, Heart, PhoneOff, Search, ShieldCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreatorGrid } from "@/components/creators/creator-card";
import { OnlineRail } from "@/components/creators/online-rail";
import { SectionTitle } from "@/components/common/page";
import { SakuraBranch, SakuraFall } from "@/components/common/sakura";
import { getCurrentUser } from "@/server/auth/session";
import { listCategories, listNewCreators, listOnlineCreators, listPopularCreators, type CreatorCard } from "@/server/services/creators";
import { getSettings } from "@/server/services/settings";
import { categoryIcon } from "@/lib/categories";
import { perMinute } from "@/lib/format";
import { cn } from "@/lib/utils";

function MoreLink({ href, children = "もっと見る" }: { href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm font-bold text-primary hover:bg-brand-soft">
      {children} <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}

/** One tilted profile photo in the hero collage. `flip` puts the name on the right (the side left uncovered). */
function HeroPhoto({ c, className, flip = false }: { c: CreatorCard; className?: string; flip?: boolean }) {
  return (
    <Link
      href={`/creators/${c.slug}`}
      className={cn("group absolute block overflow-hidden rounded-3xl bg-secondary shadow-lift ring-4 ring-white transition-transform duration-300 hover:z-20 hover:scale-[1.03]", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- user images (Supabase Storage / demo SVG), sizes vary */}
      <img src={c.imageUrl!} alt="" className="aspect-[3/4] w-full object-cover" />
      <span className={cn("absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-3 pt-8 pb-2.5 text-sm font-bold text-white", flip && "flex-row-reverse")}>
        {c.presence === "online" && <span className="size-2 rounded-full bg-online ring-2 ring-white/80" aria-hidden />}
        <span className="truncate">{c.displayName}</span>
        <span className={cn("shrink-0 text-xs tabular", flip ? "mr-auto" : "ml-auto")}>{perMinute(c.pricePerMinute)}</span>
      </span>
    </Link>
  );
}

function PricingCard() {
  return (
    <div className="relative rounded-3xl border border-white/80 bg-white/90 p-6 text-sm shadow-lift backdrop-blur">
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-brand-gradient text-white shadow-sm" aria-hidden>
          <span className="voice-bars text-base">
            <span />
            <span />
            <span />
            <span />
          </span>
        </span>
        <p className="font-heading text-base font-bold">料金のしくみ</p>
      </div>
      <dl className="mt-4 space-y-2.5 text-muted-foreground">
        <div className="flex justify-between gap-4">
          <dt>料金</dt>
          <dd className="text-foreground">出品者ごとに1分単位</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>課金</dt>
          <dd className="text-foreground">接続後から・1分未満は切り上げ</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>上限</dt>
          <dd className="text-foreground">選んだ最大通話時間まで</dd>
        </div>
      </dl>
      <p className="mt-4 rounded-xl bg-highlight-soft p-3 text-xs">
        例：300円/分 × 10分25秒 → 11分 <strong className="text-foreground">3,300円</strong>
      </p>
    </div>
  );
}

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

  // Hero collage: real listed creators with a photo, online ones first. Falls back to the pricing card.
  const seen = new Set<string>();
  const photos = [...online, ...popular, ...fresh].filter((c) => c.imageUrl && !seen.has(c.id) && seen.add(c.id)).slice(0, 3);
  const onlineLabel = online.length >= 12 ? "12人以上" : `${online.length}人`;

  return (
    <>
      {/* Hero */}
      <section className="bg-blush bg-hearts relative overflow-hidden border-b border-border/60">
        <SakuraBranch className="absolute -top-2 -right-14 w-48 opacity-85 sm:w-64 md:-top-8 md:-right-10 md:w-[34rem] md:opacity-100" />
        <SakuraBranch flip className="absolute -bottom-16 -left-20 hidden w-[26rem] rotate-180 opacity-60 lg:block" />
        <SakuraFall />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pt-8 pb-10 md:grid-cols-[1.1fr_1fr] md:items-center md:py-16">
          <div>
            <ul className="flex flex-wrap gap-2 text-xs font-bold">
              <li className="rounded-full bg-cta px-3 py-1 text-white shadow-sm">登録無料</li>
              <li className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-white/90 px-3 py-1 text-primary">
                <BadgeCheck className="size-3.5" aria-hidden />
                本人確認済みの出品者だけ
              </li>
            </ul>
            <h1 className="mt-4 text-[1.9rem] leading-snug md:text-[2.75rem] md:leading-tight">
              <span className="text-gradient">{settings.tagline}</span>
            </h1>
            <p className="mt-3 text-sm text-muted-foreground md:text-base">電話番号もアプリも不要。気になる人と、ブラウザで1分から音声通話。</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/creators">
                  <Search aria-hidden />
                  話し相手をさがす
                </Link>
              </Button>
              {!user && (
                <Button asChild size="lg" variant="outline">
                  <Link href="/register">無料会員登録</Link>
                </Button>
              )}
            </div>
            <ul className="mt-6 grid gap-1.5 text-sm">
              {["電話番号を相手に知られずに話せる", "料金は話した分だけ・1分単位", "通報・ブロックでいつでも安心"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-primary">
                    <Check className="size-3.5" strokeWidth={3} aria-hidden />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </div>

          {photos.length === 3 ? (
            <div className="relative mx-auto hidden h-[420px] w-full max-w-[460px] md:block">
              <div className="absolute top-8 -right-6 size-56 rounded-full bg-highlight/30 blur-3xl" aria-hidden />
              <div className="absolute bottom-0 -left-6 size-56 rounded-full bg-brand/25 blur-3xl" aria-hidden />
              <HeroPhoto c={photos[1]!} className="top-16 left-0 w-[42%] -rotate-6" />
              <HeroPhoto c={photos[2]!} className="top-16 right-0 w-[42%] rotate-6" flip />
              <HeroPhoto c={photos[0]!} className="top-0 left-1/2 z-10 w-[48%] -translate-x-1/2" />
              {online.length > 0 && (
                <p className="absolute bottom-6 left-2 z-10 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold shadow-lift">
                  <span className="size-2.5 animate-pulse rounded-full bg-online motion-reduce:animate-none" aria-hidden />
                  いま<span className="text-primary tabular">{onlineLabel}</span>がオンライン
                </p>
              )}
              <p className="absolute right-2 bottom-12 z-10 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold shadow-lift">
                <Heart className="size-4 fill-brand text-brand" aria-hidden />
                気になる人をお気に入りに
              </p>
            </div>
          ) : (
            <div className="relative hidden md:block">
              <div className="absolute -top-6 -right-4 size-40 rounded-full bg-highlight/25 blur-3xl" aria-hidden />
              <div className="absolute -bottom-8 -left-6 size-48 rounded-full bg-brand/25 blur-3xl" aria-hidden />
              <PricingCard />
            </div>
          )}
        </div>
      </section>

      {/* Trust band */}
      <section aria-label="安心・安全への取り組み" className="border-b border-border/60 bg-white">
        <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 md:grid-cols-4 md:py-5">
          {[
            { icon: BadgeCheck, title: "本人確認済み", body: "掲載は確認が済んだ出品者のみ" },
            { icon: PhoneOff, title: "電話番号は非公開", body: "ブラウザ同士で通話" },
            { icon: CreditCard, title: "安全なカード決済", body: "請求は話した分だけ" },
            { icon: UserX, title: "通報・ブロック", body: "困ったときはすぐに" },
          ].map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold [word-break:auto-phrase]">{title}</span>
                <span className="block text-[11px] leading-snug text-muted-foreground [word-break:auto-phrase]">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mx-auto max-w-6xl space-y-12 px-4 py-10">
        <section aria-labelledby="online-title">
          <SectionTitle id="online-title" en="ONLINE NOW" action={<MoreLink href="/creators?online=1">すべて見る</MoreLink>}>
            今すぐ話せる人
          </SectionTitle>
          <OnlineRail initial={online} />
        </section>

        {popular.length > 0 && (
          <section aria-labelledby="popular-title">
            <SectionTitle id="popular-title" en="POPULAR" action={<MoreLink href="/creators?sort=popular" />}>
              人気の出品者
            </SectionTitle>
            <CreatorGrid items={popular} />
          </section>
        )}

        {fresh.length > 0 && (
          <section aria-labelledby="new-title">
            <SectionTitle id="new-title" en="NEW FACE" action={<MoreLink href="/creators?sort=new" />}>
              新しく登録された出品者
            </SectionTitle>
            <CreatorGrid items={fresh} ribbon="NEW" />
          </section>
        )}

        <section aria-labelledby="cat-title">
          <SectionTitle id="cat-title" en="CATEGORY">
            カテゴリーからさがす
          </SectionTitle>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {categories.map((c) => {
              const Icon = categoryIcon(c.icon);
              return (
                <li key={c.id}>
                  <Link
                    href={`/categories/${c.slug}`}
                    className="flex h-full items-center gap-2.5 rounded-full border border-border bg-white py-2 pr-4 pl-2 text-sm font-bold shadow-card transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lift lg:flex-col lg:rounded-2xl lg:px-2 lg:py-4 lg:text-center"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-gradient text-white shadow-sm lg:size-11">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    {c.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="how-title" className="bg-seigaiha overflow-hidden rounded-3xl bg-secondary p-5 md:p-8 [--seigaiha-opacity:0.08]">
          <SectionTitle id="how-title" en="HOW TO USE" action={<MoreLink href="/how-it-works">詳しく見る</MoreLink>}>
            ご利用の流れ
          </SectionTitle>
          <ol className="grid gap-3 md:grid-cols-3 md:gap-5">
            {[
              { n: 1, title: "話し相手をさがす", body: "カテゴリーやキーワード、オンライン状況から気になる人を見つけます。" },
              { n: 2, title: "通話を申し込む", body: "カードで支払いを承認。請求されるのは実際に話した分だけです。" },
              { n: 3, title: "ブラウザで通話", body: "アプリは不要。電話番号は相手に伝わりません。" },
            ].map((s) => (
              <li key={s.n} className="relative flex gap-4 rounded-2xl bg-white p-5 shadow-card md:flex-col md:gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-cta font-heading text-white shadow-md shadow-primary/25">
                  <span className="flex flex-col items-center leading-none">
                    <span className="text-[9px] tracking-widest">STEP</span>
                    <span className="text-lg font-bold">{s.n}</span>
                  </span>
                </span>
                <div>
                  <p className="font-heading text-base font-bold">{s.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="flex flex-col items-start gap-4 rounded-3xl border border-border bg-white p-5 shadow-card md:flex-row md:items-center md:p-7">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-soft text-primary">
            <ShieldCheck className="size-7" aria-hidden />
          </span>
          <div className="flex-1">
            <h2 className="text-lg font-bold">安心してご利用いただくために</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              出品者の本人確認、通報・ブロック、運営による確認など、安全への取り組みをご紹介しています。
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/safety">安心・安全への取り組み</Link>
          </Button>
        </section>

        <section className="bg-cta bg-seigaiha relative flex flex-col items-start gap-4 overflow-hidden rounded-3xl p-6 text-white md:flex-row md:items-center md:p-8 [--seigaiha-color:white] [--seigaiha-opacity:0.16] [--seigaiha-size:56px]">
          <Heart className="pointer-events-none absolute -right-6 -bottom-8 size-44 fill-white/10 text-white/0" aria-hidden />
          <div className="relative flex-1">
            <p className="font-heading text-[11px] font-bold tracking-[0.28em]" aria-hidden>
              FOR CREATORS
            </p>
            <h2 className="mt-1.5 text-xl font-bold">出品者として話してみませんか</h2>
            <p className="mt-1 text-sm text-white/95">
              料金は自分で設定、報酬は売上の{100 - settings.feeRateBps / 100}%。{!settings.publicCreatorSignup && "現在は招待制です。"}
            </p>
          </div>
          <Link
            href="/become-creator"
            className="relative inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-white px-6 text-base font-bold text-primary shadow-lg transition-colors hover:bg-brand-soft"
          >
            詳しく見る
            <ArrowRight className="size-5" aria-hidden />
          </Link>
        </section>
      </div>
    </>
  );
}
