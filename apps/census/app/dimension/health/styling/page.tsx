import type { Metadata } from 'next';

import { StylingScreen } from '@/components/StylingScreen';
import { STYLING_PAGES } from '@/lib/styling-pages.ts';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { loadHomeView } from '../../../home-view';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: STYLING_PAGES.href,
    title: `${STYLING_PAGES.title} · ${siteTitle((await loadHomeView()).repoName)}`,
    description:
      'What the CSS repeats, overcomplicates or leaves unused, by priority and by kind.',
  });
}

export default async function StylingPage() {
  return <StylingScreen view={await loadHomeView()} />;
}
