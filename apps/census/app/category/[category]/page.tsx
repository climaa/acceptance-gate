import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HomeScreen } from '@/components/HomeScreen';
import { categorySubtitle, categoryTitle } from '@/lib/category-view.ts';
import { categoryHref, categoryOf } from '@/lib/filter.ts';
import { CATEGORIES } from '@/lib/measurement.ts';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { loadHomeView } from '../../home-view';

export function generateStaticParams() {
  return CATEGORIES.map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: PageProps<'/category/[category]'>): Promise<Metadata> {
  const category = categoryOf((await params).category);
  const site = siteTitle((await loadHomeView()).repoName);
  if (category === null) return { title: site };

  return pageMetadata({
    path: categoryHref(category),
    title: `${categoryTitle(category)} · ${site}`,
    description: categorySubtitle(category),
  });
}

/** The home kept to one category: prerendered from that category's workspaces alone. */
export default async function CategoryPage({
  params,
}: PageProps<'/category/[category]'>) {
  const category = categoryOf((await params).category);
  if (category === null) notFound();
  const view = await loadHomeView(category);
  // Only a local console sets it; the deployed build renders the card as measured.
  const refreshable = Boolean(process.env.CENSUS_REFRESH_REPO);

  return <HomeScreen view={view} category={category} refreshable={refreshable} />;
}
