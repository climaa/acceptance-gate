import type { MetadataRoute } from 'next';

import { dimensionHref } from '@/lib/filter.ts';
import { DIMENSIONS } from '@/lib/measurement.ts';
import { absoluteUrl } from '@/lib/site.ts';
import { loadWorkspaceParams } from './workspace-view';

/**
 * Every address census has: the home, one page per dimension, and one page per
 * workspace the committed measurement lists. Read from the same params
 * `generateStaticParams` returns, so a workspace with a page cannot be left out
 * of here.
 *
 * A `?category=` view is absent: it is the same page to its canonical. No
 * `lastModified`, as in apps/manual: the page is regenerated about
 * daily, and that date would claim a change the measurement did not make.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const params = await loadWorkspaceParams();

  return [
    { url: absoluteUrl('/') },
    ...DIMENSIONS.map((dimension) => ({ url: absoluteUrl(dimensionHref(dimension)) })),
    ...params.map(({ workspace }) => ({ url: absoluteUrl(`/${workspace}`) })),
  ];
}
