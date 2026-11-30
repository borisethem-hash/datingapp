import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle } from "@/components/common/page";
import { ImageManager } from "@/components/creator/image-manager";
import { CreatorProfileForm } from "@/components/creator/profile-form";
import { PriceForm } from "@/components/creator/price-form";
import { PROFILE_STATUS, Panel, ProfileStatusPill } from "@/components/creator/status";
import { requirePageCreator } from "@/server/auth/session";
import { MAX_CREATOR_IMAGES, getOwnCreatorProfile, listCategories } from "@/server/services/creators";
import { getSettings } from "@/server/services/settings";
import { getEnv } from "@/server/env";

export const metadata: Metadata = { title: "プロフィール編集" };

export default async function CreatorProfileEditPage() {
  const user = await requirePageCreator("/creator/profile");
  const [own, categories, settings] = await Promise.all([getOwnCreatorProfile(user.creatorId), listCategories(), getSettings()]);
  const p = own.profile;
  const creatorShareBps = Math.max(0, 10000 - settings.feeRateBps - (settings.paymentFeeBearer === "creator" ? settings.paymentFeeRateBps : 0));

  return (
    <PageContainer>
      <PageTitle
        title="プロフィール編集"
        description="写真・自己紹介・料金を設定します。購入者が「話してみたい」と思えるプロフィールを作りましょう。"
        actions={
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link href={`/creators/${p.slug}`}>
              <ExternalLink aria-hidden />
              公開ページ
            </Link>
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl bg-secondary p-3 text-sm">
        <span className="text-muted-foreground">審査状況</span>
        <ProfileStatusPill status={p.status} />
        <span className="text-xs text-muted-foreground">{PROFILE_STATUS[p.status]?.description}</span>
      </div>
      {p.status === "rejected" && p.review_note && (
        <div role="alert" className="mb-5 flex items-start gap-2 rounded-2xl bg-danger-soft p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <p className="whitespace-pre-wrap">
            <strong className="text-destructive">運営からのコメント：</strong>
            {p.review_note}
          </p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-5">
          <Panel id="images" labelledBy="images-title" className="scroll-mt-32">
            <h2 id="images-title" className="mb-3 text-base font-bold">
              プロフィール写真
            </h2>
            <ImageManager images={own.images.map((i) => ({ id: i.id, url: i.url, isAiGenerated: i.is_ai_generated }))} max={MAX_CREATOR_IMAGES} />
          </Panel>

          <Panel id="profile" labelledBy="profile-title" className="scroll-mt-32">
            <h2 id="profile-title" className="mb-4 text-base font-bold">
              基本情報
            </h2>
            <CreatorProfileForm
              initial={{
                displayName: p.display_name,
                slug: p.slug,
                catchphrase: p.catchphrase,
                introduction: p.introduction,
                topics: p.topics,
                availableHoursNote: p.available_hours_note,
                notes: p.notes,
                acceptsReservations: p.accepts_reservations,
                usesAiContent: p.uses_ai_content,
                aiDisclosure: p.ai_disclosure,
                categoryIds: own.categoryIds,
              }}
              categories={categories.map((c) => ({ id: c.id, name: c.name, description: c.description }))}
              status={p.status}
              profileBaseUrl={getEnv().appUrl}
            />
          </Panel>
        </div>

        <div className="grid min-w-0 content-start gap-5 lg:sticky lg:top-32 lg:self-start">
          <Panel id="price" labelledBy="price-title">
            <h2 id="price-title" className="mb-3 text-base font-bold">
              料金
            </h2>
            <PriceForm
              current={p.price_per_minute}
              min={settings.minPricePerMinute}
              max={settings.maxPricePerMinute}
              step={settings.priceStep}
              creatorShareBps={creatorShareBps}
            />
          </Panel>
          <Panel labelledBy="tips-title" className="bg-brand-soft/60">
            <h2 id="tips-title" className="mb-2 text-sm font-bold">
              プロフィール作成のコツ
            </h2>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>明るい写真を先頭に。雰囲気が伝わる写真を複数枚載せると選ばれやすくなります。</li>
              <li>自己紹介では「どんな時間を過ごせるか」を具体的に書きましょう。</li>
              <li>連絡先（SNS・LINE・電話番号など）や外部サービスへの誘導は記載できません。</li>
            </ul>
          </Panel>
        </div>
      </div>
    </PageContainer>
  );
}
