import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { BadgeCheck, Clock, Info, MessageSquareText, Phone, Sparkles, TriangleAlert } from "lucide-react";
import { Gallery } from "@/components/creators/gallery";
import { ProfileCta } from "@/components/creators/profile-cta";
import { ProfileViewTracker } from "@/components/creators/profile-tracker";
import { FavoriteButton } from "@/components/creators/favorite-button";
import { RatingInline, Stars } from "@/components/creators/rating";
import { ProfileSafetyBar, UnblockButton } from "@/components/safety/safety-actions";
import { LivePresenceBadge, PresenceRealtime } from "@/components/creators/live-presence";
import { ReviewReportButton } from "@/components/safety/review-report-button";
import { EmptyState } from "@/components/common/empty-state";
import { getCurrentUser } from "@/server/auth/session";
import { getCreatorBySlug, listReviews } from "@/server/services/creators";
import { getSettings } from "@/server/services/settings";
import { getEnv } from "@/server/env";
import { durationJa, perMinute, relativeJa, dateJa } from "@/lib/format";
import { minutesToHHMM } from "@/domain/time";
import { WEEKDAY_LABELS } from "@/domain/slots";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ reviews?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = await getCreatorBySlug(slug, null);
  const settings = await getSettings();
  if (!c) return { title: "出品者が見つかりません", robots: { index: false } };
  const title = `${c.displayName}さんと話す（${perMinute(c.pricePerMinute)}）`;
  const description = [c.catchphrase, c.introduction?.slice(0, 90)].filter(Boolean).join(" ｜ ");
  return {
    title,
    description,
    alternates: { canonical: `/creators/${c.slug}` },
    openGraph: { type: "profile", title: `${title} | ${settings.serviceName}`, description, url: `/creators/${c.slug}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function CreatorProfilePage({ params, searchParams }: Props) {
  const [{ slug }, sp, user, settings] = await Promise.all([params, searchParams, getCurrentUser(), getSettings()]);
  const isStaff = Boolean(user?.roles.includes("admin") || user?.roles.includes("moderator"));
  const c = await getCreatorBySlug(slug, user ? { id: user.id, isStaff } : null);
  if (!c) notFound();
  const reviewPage = Math.max(1, Number(sp.reviews) || 1);
  const reviews = await listReviews(c.id, reviewPage, 5);
  const isOwner = user?.id === c.userId;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const env = getEnv();
  const profileUrl = `${env.appUrl}/creators/${c.slug}`;
  const reviewPages = Math.max(1, Math.ceil(reviews.total / 5));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${c.displayName}さんとの音声通話`,
    description: c.catchphrase ?? undefined,
    url: profileUrl,
    provider: { "@type": "Organization", name: settings.serviceName, url: env.appUrl },
    areaServed: "JP",
    offers: {
      "@type": "Offer",
      priceCurrency: "JPY",
      priceSpecification: { "@type": "UnitPriceSpecification", price: c.pricePerMinute, priceCurrency: "JPY", unitText: "分" },
    },
    ...(c.ratingCount > 0 && !c.isDemo
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: c.ratingAvg, reviewCount: c.ratingCount, bestRating: 5, worstRating: 1 } }
      : {}),
  };

  return (
    <div className="mx-auto max-w-6xl pb-28 md:px-4 md:py-6 md:pb-6">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <ProfileViewTracker creatorId={c.id} />
      <PresenceRealtime />
      {!c.isPublic && (
        <p className="m-4 flex items-center gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning md:mx-0">
          <Info className="size-4 shrink-0" aria-hidden />
          このページは非公開です（本人・運営のみ閲覧可能なプレビュー）。審査と本人確認の完了後に公開されます。
        </p>
      )}
      {c.blockedByViewer && (
        <div className="m-4 flex flex-wrap items-center gap-3 rounded-lg bg-secondary p-3 text-sm md:mx-0">
          <span className="min-w-0 flex-1">{c.displayName}さんをブロックしています。通話・予約はできません。</span>
          <UnblockButton target={{ creatorId: c.id }} name={c.displayName} />
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-[minmax(0,420px)_1fr] lg:grid-cols-[420px_1fr_300px]">
        <div className="md:sticky md:top-20 md:self-start">
          <Gallery
            images={c.images}
            name={c.displayName}
            overlay={
              <div className="absolute top-3 left-3 flex gap-2">
                <LivePresenceBadge creatorId={c.id} initial={c.presence} solid />
                {c.isDemo && <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] leading-5 font-bold text-white">DEMO</span>}
              </div>
            }
          />
        </div>

        <div className="min-w-0 space-y-5 px-4 md:px-0">
          <header className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold md:text-[1.75rem]">{c.displayName}</h1>
                {c.verified && (
                  <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-primary">
                    <BadgeCheck className="size-3.5" aria-hidden />
                    本人確認済み
                  </p>
                )}
              </div>
              {!isOwner && <FavoriteButton creatorId={c.id} initial={c.isFavorite} withLabel className="shrink-0" />}
            </div>
            {c.catchphrase && <p className="text-base font-bold">{c.catchphrase}</p>}
            {c.categories.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="カテゴリー">
                {c.categories.map((cat) => (
                  <li key={cat.slug}>
                    <Link href={`/categories/${cat.slug}`} className="inline-block rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-primary hover:bg-brand/15">
                      #{cat.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <ProfileSafetyBar creatorId={c.id} name={c.displayName} shareUrl={profileUrl} canModerate={!isOwner} blocked={c.blockedByViewer} />
          </header>

          <section aria-labelledby="basic-title" className="overflow-hidden rounded-2xl border bg-white">
            <div className="border-b bg-secondary/60 px-4 py-2.5">
              <h2 id="basic-title" className="heading-bar text-sm font-bold">
                基本プロフィール
              </h2>
            </div>
            <dl className="divide-y text-sm">
              {[
                { label: "料金", value: <span className="font-bold text-primary tabular">{perMinute(c.pricePerMinute)}</span> },
                { label: "評価", value: <RatingInline avg={c.ratingAvg} count={c.ratingCount} className="text-sm" /> },
                {
                  label: "通話実績",
                  value: (
                    <span className="tabular">
                      {c.callCount}件{c.totalCallSeconds > 0 && <span className="text-muted-foreground">（累計 {durationJa(c.totalCallSeconds)}）</span>}
                    </span>
                  ),
                },
                {
                  label: "最終活動",
                  value: (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5 text-muted-foreground" aria-hidden />
                      {relativeJa(c.lastActiveAt)}
                    </span>
                  ),
                },
                { label: "予約", value: c.reservable ? "受付中" : "受付していません" },
                { label: "本人確認", value: c.verified ? "確認済み" : "未確認" },
              ].map((row) => (
                <div key={row.label} className="grid grid-cols-[6.5rem_1fr] gap-3 px-4 py-2.5">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="min-w-0">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-2xl bg-brand-soft p-4 md:p-5" aria-labelledby="price-title">
            <h2 id="price-title" className="flex items-center gap-1.5 text-sm font-bold">
              <Phone className="size-4 text-primary" aria-hidden />
              料金について
            </h2>
            <p className="mt-1 text-2xl font-bold text-primary tabular">{perMinute(c.pricePerMinute)}</p>
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
              <li>双方の音声がつながった時点から課金。呼び出し中・接続待ちは無料です。</li>
              <li>通話全体の秒数を1分単位で切り上げて計算します（例：10分25秒 → 11分）。</li>
              <li>通話前に最大通話時間（最大{settings.maxCallMinutes}分）を選び、その金額の支払承認を行います。実際の通話分のみ請求され、残りは解放されます。</li>
            </ul>
          </section>

          {c.usesAiContent && (
            <p className="flex gap-2 rounded-2xl border border-highlight/50 bg-highlight-soft p-3 text-sm">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <span>
                <strong>AIの利用について：</strong>
                {c.aiDisclosure}
              </span>
            </p>
          )}

          {c.introduction && (
            <section aria-labelledby="intro-title" className="rounded-2xl border bg-white p-4 md:p-5">
              <h2 id="intro-title" className="heading-bar mb-3 text-base font-bold">自己紹介</h2>
              <p className="text-sm whitespace-pre-wrap">{c.introduction}</p>
            </section>
          )}
          {c.topics && (
            <section aria-labelledby="topics-title" className="rounded-2xl border bg-white p-4 md:p-5">
              <h2 id="topics-title" className="heading-bar mb-3 text-base font-bold">話せる内容</h2>
              <p className="text-sm whitespace-pre-wrap">{c.topics}</p>
            </section>
          )}
          <section aria-labelledby="hours-title" className="rounded-2xl border bg-white p-4 md:p-5">
            <h2 id="hours-title" className="heading-bar mb-3 text-base font-bold">対応可能な時間帯</h2>
            {c.availableHoursNote && <p className="mb-2 text-sm whitespace-pre-wrap">{c.availableHoursNote}</p>}
            {c.weekly.length > 0 ? (
              <table className="w-full max-w-md text-sm">
                <caption className="sr-only">曜日別の予約受付時間</caption>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                    const ws = c.weekly.filter((w) => w.dayOfWeek === d);
                    return (
                      <tr key={d} className="border-b last:border-0">
                        <th scope="row" className="w-12 py-1.5 text-left font-medium">
                          {WEEKDAY_LABELS[d]}
                        </th>
                        <td className="py-1.5 tabular text-muted-foreground">
                          {ws.length ? ws.map((w) => `${minutesToHHMM(w.startMinute)}〜${minutesToHHMM(w.endMinute)}`).join(" / ") : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted-foreground">予約受付時間は設定されていません。オンライン時に通話できます。</p>
            )}
          </section>
          {c.notes && (
            <section aria-labelledby="notes-title" className="rounded-2xl border border-warning/25 bg-warning-soft/60 p-4 md:p-5">
              <h2 id="notes-title" className="mb-2 flex items-center gap-1.5 text-base font-bold">
                <TriangleAlert className="size-4 text-warning" aria-hidden />
                注意事項
              </h2>
              <p className="text-sm whitespace-pre-wrap">{c.notes}</p>
            </section>
          )}

          <section aria-labelledby="reviews-title" className="rounded-2xl border bg-white p-4 md:p-5">
            <h2 id="reviews-title" className="heading-bar mb-3 flex items-center gap-2 text-base font-bold">
              <MessageSquareText className="size-4 text-primary" aria-hidden />
              レビュー（{reviews.total}件）
            </h2>
            {reviews.items.length === 0 ? (
              <EmptyState title="まだレビューはありません" description="レビューは実際に通話・決済が完了した方のみ投稿できます。" />
            ) : (
              <ul className="space-y-3">
                {reviews.items.map((r) => (
                  <li key={r.id} className="rounded-xl bg-secondary/60 p-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <Stars value={r.rating} size="size-3.5" />
                      <span className="text-xs text-muted-foreground">
                        {r.nickname} さん・<span className="whitespace-nowrap">{dateJa(r.created_at)}</span>
                      </span>
                      <span className="ml-auto inline-flex items-center gap-0.5 text-[11px] font-bold whitespace-nowrap text-primary">
                        <BadgeCheck className="size-3" aria-hidden />
                        通話実績あり
                      </span>
                    </div>
                    {r.body && <p className="mt-1.5 text-sm whitespace-pre-wrap">{r.body}</p>}
                    <div className="mt-1 flex justify-end">
                      <ReviewReportButton reviewId={r.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {reviewPages > 1 && (
              <nav className="mt-3 flex justify-center gap-3 text-sm" aria-label="レビューのページ送り">
                {reviewPage > 1 && <Link href={`?reviews=${reviewPage - 1}#reviews-title`} className="text-primary">前の5件</Link>}
                <span className="tabular text-muted-foreground">
                  {reviewPage} / {reviewPages}
                </span>
                {reviewPage < reviewPages && <Link href={`?reviews=${reviewPage + 1}#reviews-title`} className="text-primary">次の5件</Link>}
              </nav>
            )}
          </section>
        </div>

        <div className="md:col-span-2 lg:col-span-1">
          <div className="lg:sticky lg:top-20">
            <ProfileCta
              creatorId={c.id}
              price={c.pricePerMinute}
              initialPresence={c.presence}
              reservable={c.reservable}
              purchasable={c.callable && settings.paymentsEnabled && !c.blockedByViewer && !c.blockedViewer}
              isOwner={isOwner}
              maxCallMinutes={settings.maxCallMinutes}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
