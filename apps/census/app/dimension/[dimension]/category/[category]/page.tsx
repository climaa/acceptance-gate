import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DimensionScreen } from '@/components/DimensionScreen';
import { categorySubtitle, categoryTitle } from '@/lib/category-view.ts';
import { categoryOf, dimensionOf, filterHref } from '@/lib/filter.ts';
import { CATEGORIES, DIMENSIONS } from '@/lib/measurement.ts';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { loadHomeView } from '../../../../home-view';

type Props = PageProps<'/dimension/[dimension]/category/[category]'>;

export function generateStaticParams() {
  return DIMENSIONS.flatMap((dimension) =>
    CATEGORIES.map((category) => ({ dimension, category })),
  );
}

/** The dimension and the category the address names, or `null` when either names none. */
async function filterOf(params: Props['params']) {
  const segments = await params;
  const dimension = dimensionOf(segments.dimension);
  const category = categoryOf(segments.category);
  return dimension === null || category === null ? null : { dimension, category };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const filter = await filterOf(params);
  const site = siteTitle((await loadHomeView()).repoName);
  if (filter === null) return { title: site };

  return pageMetadata({
    path: filterHref(filter),
    title: `${categoryTitle(filter.category, filter.dimension)} · ${site}`,
    description: categorySubtitle(filter.category, filter.dimension),
  });
}

/** A dimension's page kept to one category: prerendered from that category's workspaces alone. */
export default async function DimensionCategoryPage({ params }: Props) {
  const filter = await filterOf(params);
  if (filter === null) notFound();
  const view = await loadHomeView(filter.category);
  // Only a local console sets it; the deployed build renders the card as measured.
  const refreshable = Boolean(process.env.CENSUS_REFRESH_REPO);

  return <DimensionScreen view={view} {...filter} refreshable={refreshable} />;
}
