import type { MetadataRoute } from 'next';

import { DEAD_PAGES } from '@/lib/dead-code-pages.ts';
import { filterHref } from '@/lib/filter.ts';
import type { KindPages } from '@/lib/kind-pages.ts';
import { CATEGORIES, DIMENSIONS } from '@/lib/measurement.ts';
import { absoluteUrl } from '@/lib/site.ts';
import { STYLING_PAGES } from '@/lib/styling-pages.ts';
import { loadWorkspaceParams } from './workspace-view';

/** The page over every kind of a Health card's findings, then one per kind. */
const pagesOf = <K extends string>({ href, kinds, hrefOf }: KindPages<K>) => [
  href,
  ...kinds.map(hrefOf),
];

/**
 * Every address census has: the home and one page per dimension, each again per
 * category, the dead code and styling pages under Health, and one page per workspace the
 * committed measurement lists. Read from the same params `generateStaticParams`
 * returns, so a workspace with a page cannot be left out of here.
 *
 * No `lastModified`, as in apps/manual: the page is regenerated about
 * daily, and that date would claim a change the measurement did not make.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const params = await loadWorkspaceParams();

  const filters = [null, ...CATEGORIES].flatMap((category) =>
    [null, ...DIMENSIONS].map((dimension) => ({ dimension, category })),
  );

  return [
    ...filters.map((filter) => ({ url: absoluteUrl(filterHref(filter)) })),
    ...[...pagesOf(DEAD_PAGES), ...pagesOf(STYLING_PAGES)].map((href) => ({
      url: absoluteUrl(href),
    })),
    ...params.map(({ workspace }) => ({ url: absoluteUrl(`/${workspace}`) })),
  ];
}
