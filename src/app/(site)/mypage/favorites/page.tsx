import type { Metadata } from "next";
import Link from "next/link";
import { Heart, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { CreatorGrid } from "@/components/creators/creator-card";
import { requirePageUser } from "@/server/auth/session";
import { listFavoriteCreators } from "@/server/services/creators";

export const metadata: Metadata = { title: "お気に入り", robots: { index: false } };

export default async function FavoritesPage() {
  const user = await requirePageUser("/mypage/favorites");
  const items = await listFavoriteCreators(user.id);
  const online = items.filter((c) => c.presence === "online").length;

  return (
    <PageContainer>
      <PageTitle
        title="お気に入り"
        back="/mypage"
        description={items.length > 0 ? `${items.length}人の出品者${online > 0 ? `（うち${online}人が今すぐ話せます）` : ""}` : undefined}
      />
      {items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="お気に入りはまだありません"
          description="気になる出品者のページや一覧で、ハートのボタンを押すとここに追加されます。"
          action={
            <Button asChild className="rounded-full">
              <Link href="/creators">
                <Search aria-hidden />
                話し相手をさがす
              </Link>
            </Button>
          }
        />
      ) : (
        <CreatorGrid items={items} />
      )}
    </PageContainer>
  );
}
