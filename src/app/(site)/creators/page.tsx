import type { Metadata } from "next";
import { PageContainer, PageTitle } from "@/components/common/page";
import { SearchView, type SearchParams } from "@/components/creators/search-view";
import { getCurrentUser } from "@/server/auth/session";
import { listCategories } from "@/server/services/creators";

export const metadata: Metadata = {
  title: "出品者をさがす",
  description: "雑談・恋愛相談・仕事の悩み・趣味など、話したい出品者をカテゴリーや料金、オンライン状況から探せます。",
  alternates: { canonical: "/creators" },
};

export default async function CreatorsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [sp, user, categories] = await Promise.all([searchParams, getCurrentUser(), listCategories()]);
  return (
    <PageContainer>
      <PageTitle title="出品者をさがす" description="オンラインの出品者とはすぐに、オフラインの出品者とは予約して話せます。" />
      <SearchView sp={sp} basePath="/creators" categories={categories} viewerId={user?.id ?? null} />
    </PageContainer>
  );
}
