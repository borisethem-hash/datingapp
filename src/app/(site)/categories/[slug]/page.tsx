import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer, PageTitle } from "@/components/common/page";
import { SearchView, type SearchParams } from "@/components/creators/search-view";
import { getCurrentUser } from "@/server/auth/session";
import { getCategory, listCategories } from "@/server/services/creators";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const cat = await getCategory(slug);
  if (!cat) return { title: "カテゴリーが見つかりません" };
  return {
    title: `${cat.name}の出品者`,
    description: cat.description ?? `${cat.name}のテーマで話せる出品者の一覧です。`,
    alternates: { canonical: `/categories/${cat.slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> }) {
  const [{ slug }, sp, user, categories] = await Promise.all([params, searchParams, getCurrentUser(), listCategories()]);
  const cat = await getCategory(slug);
  if (!cat) notFound();
  return (
    <PageContainer>
      <PageTitle title={cat.name} description={cat.description ?? undefined} back="/creators" />
      <SearchView sp={sp} basePath={`/categories/${cat.slug}`} categories={categories} viewerId={user?.id ?? null} forcedCategory={cat.slug} />
    </PageContainer>
  );
}
