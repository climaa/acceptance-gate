import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DimensionScreen } from '@/components/DimensionScreen';
import { FilteredDimension } from '@/components/Filtered';
import { DIMENSION_SUBTITLE } from '@/lib/dimension-view.ts';
import { dimensionHref, dimensionOf } from '@/lib/filter.ts';
import { DIMENSIONS } from '@/lib/measurement.ts';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { DIMENSION_LABEL } from '@/lib/trend.ts';
import { loadHomeView } from '../../home-view';

export function generateStaticParams() {
  return DIMENSIONS.map((dimension) => ({ dimension }));
}

export async function generateMetadata({
  params,
}: PageProps<'/dimension/[dimension]'>): Promise<Metadata> {
  const dimension = dimensionOf((await params).dimension);
  const site = siteTitle((await loadHomeView()).repoName);
  if (dimension === null) return { title: site };

  return pageMetadata({
    path: dimensionHref(dimension),
    title: `${DIMENSION_LABEL[dimension]} · ${site}`,
    description: DIMENSION_SUBTITLE[dimension],
  });
}

export default async function DimensionPage({
  params,
}: PageProps<'/dimension/[dimension]'>) {
  const dimension = dimensionOf((await params).dimension);
  if (dimension === null) notFound();
  const view = await loadHomeView();
  // Only a local console sets it; the deployed build renders the card as measured.
  const refreshable = Boolean(process.env.CENSUS_REFRESH_REPO);

  // Prerendered already kept to the dimension; `?category=` applies in the browser.
  return (
    <Suspense
      fallback={
        <DimensionScreen view={view} dimension={dimension} refreshable={refreshable} />
      }
    >
      <FilteredDimension view={view} dimension={dimension} refreshable={refreshable} />
    </Suspense>
  );
}
