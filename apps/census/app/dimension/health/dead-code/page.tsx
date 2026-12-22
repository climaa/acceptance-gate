import type { Metadata } from 'next';

import { DeadCodeScreen } from '@/components/DeadCodeScreen';
import { DEAD_CODE_HREF, DEAD_CODE_TITLE } from '@/lib/dead-code-pages.ts';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { loadHomeView } from '../../../home-view';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: DEAD_CODE_HREF,
    title: `${DEAD_CODE_TITLE} · ${siteTitle((await loadHomeView()).repoName)}`,
    description: 'What nothing imports, by priority and by kind.',
  });
}

export default async function DeadCodePage() {
  return <DeadCodeScreen view={await loadHomeView()} />;
}
