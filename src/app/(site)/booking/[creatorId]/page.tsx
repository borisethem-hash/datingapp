import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarX2, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { UserAvatar } from "@/components/common/user-avatar";
import { requirePageUser } from "@/server/auth/session";
import { getCreatorPublicById, getCreatorSchedules } from "@/server/services/creators";
import { getSettings } from "@/server/services/settings";
import { jstDateString } from "@/domain/time";
import { perMinute } from "@/lib/format";
import { BookingClient } from "./booking-client";

export const metadata: Metadata = { title: "通話の予約", robots: { index: false, follow: false } };

type Props = { params: Promise<{ creatorId: string }> };

export default async function BookingPage({ params }: Props) {
  const { creatorId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(creatorId)) notFound();
  const user = await requirePageUser(`/booking/${creatorId}`);
  const [creator, settings] = await Promise.all([getCreatorPublicById(creatorId), getSettings()]);
  if (!creator) notFound();

  const isPublic = creator.status === "approved" && creator.verification_status === "verified" && creator.account_status === "active";
  if (!isPublic && creator.user_id !== user.id) notFound();
  const schedules = await getCreatorSchedules(creator.id);
  const hasSchedule = schedules.some((s) => s.is_available);

  let blocker: string | null = null;
  if (creator.user_id === user.id) blocker = "ご自身の予約はできません。";
  else if (user.status !== "active") blocker = "アカウントが利用停止中のため、予約できません。";
  else if (!settings.paymentsEnabled) blocker = "現在、決済の受付を一時停止しているため予約できません。";
  else if (!creator.accepts_reservations || !hasSchedule) blocker = "この出品者は現在予約を受け付けていません。";

  return (
    <PageContainer narrow className="pb-40">
      <div className="mb-4 flex items-center gap-3">
        <Link href={`/creators/${creator.slug}`} className="-ml-2 grid size-9 shrink-0 place-items-center rounded-md hover:bg-muted" aria-label="プロフィールに戻る">
          <ChevronLeft className="size-5" />
        </Link>
        <UserAvatar name={creator.display_name} src={creator.image_url} className="size-11 ring-2 ring-white shadow-card" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg leading-tight">{creator.display_name}さんと通話の予約</h1>
          <p className="text-sm text-muted-foreground tabular">{perMinute(creator.price_per_minute)}</p>
        </div>
      </div>

      {blocker ? (
        <EmptyState
          icon={CalendarX2}
          title={blocker}
          action={
            <Button asChild variant="outline" className="rounded-full">
              <Link href={`/creators/${creator.slug}`}>プロフィールに戻る</Link>
            </Button>
          }
        />
      ) : (
        <BookingClient
          creator={{ id: creator.id, slug: creator.slug, displayName: creator.display_name, pricePerMinute: creator.price_per_minute }}
          durations={[...settings.reservationDurations].sort((a, b) => a - b)}
          today={jstDateString(new Date())}
          maxAdvanceDays={settings.reservationMaxAdvanceDays}
          minLeadMinutes={settings.reservationMinLeadMinutes}
          requiresApproval={settings.reservationRequiresApproval}
          freeCancelHours={settings.reservationFreeCancelHours}
          joinWindowMinutes={settings.reservationJoinWindowMinutes}
        />
      )}
    </PageContainer>
  );
}
