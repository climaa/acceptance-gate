import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { StylingKindScreen } from '@/components/StylingScreen';
import { STYLING_PAGES } from '@/lib/styling-pages.ts';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { loadHomeView } from '../../../../home-view';

export function generateStaticParams() {
  return STYLING_PAGES.kinds.map((kind) => ({ kind }));
}

export async function generateMetadata({
  params,
}: PageProps<'/dimension/health/styling/[kind]'>): Promise<Metadata> {
  const kind = STYLING_PAGES.kindOf((await params).kind);
  const site = siteTitle((await loadHomeView()).repoName);
  if (kind === null) return { title: site };

  const { title } = STYLING_PAGES.names[kind];
  return pageMetadata({
    path: STYLING_PAGES.hrefOf(kind),
    title: `${title} · ${site}`,
    description: `${title}, by priority, each with the prompt that addresses it.`,
  });
}

export default async function StylingKindPage({
  params,
}: PageProps<'/dimension/health/styling/[kind]'>) {
  const kind = STYLING_PAGES.kindOf((await params).kind);
  if (kind === null) notFound();
  return <StylingKindScreen view={await loadHomeView()} kind={kind} />;
}
