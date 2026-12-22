import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DeadKindScreen } from '@/components/DeadCodeScreen';
import {
  DEAD_KIND_NAME,
  DEAD_KINDS,
  deadKindHref,
  deadKindOf,
} from '@/lib/dead-code-pages.ts';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { loadHomeView } from '../../../../home-view';

export function generateStaticParams() {
  return DEAD_KINDS.map((kind) => ({ kind }));
}

export async function generateMetadata({
  params,
}: PageProps<'/dimension/health/dead-code/[kind]'>): Promise<Metadata> {
  const kind = deadKindOf((await params).kind);
  const site = siteTitle((await loadHomeView()).repoName);
  if (kind === null) return { title: site };

  const { title } = DEAD_KIND_NAME[kind];
  return pageMetadata({
    path: deadKindHref(kind),
    title: `${title} · ${site}`,
    description: `${title}, by priority, each with the prompt that addresses it.`,
  });
}

export default async function DeadKindPage({
  params,
}: PageProps<'/dimension/health/dead-code/[kind]'>) {
  const kind = deadKindOf((await params).kind);
  if (kind === null) notFound();
  return <DeadKindScreen view={await loadHomeView()} kind={kind} />;
}
