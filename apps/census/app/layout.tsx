import { SiteAnalytics } from '@gate/next-kit/analytics';
import { releaseTags } from '@gate/next-kit/release-tags';
import type { Metadata } from 'next';

import { FilteredFrame } from '@/components/Filtered';
import { SITE_SHARE_IMAGES } from '@/lib/share.ts';
import { SITE_DESCRIPTION, SITE_OPEN_GRAPH, SITE_URL, siteTitle } from '@/lib/site.ts';
import { CENSUS_VERSION, releaseOf } from '@/lib/version.ts';
import { shellViewOf } from '@/lib/home.ts';
import { loadHomeView } from './home-view';
import { loadLook } from './look';
import { THEME_SCRIPT } from './theme';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  return {
    // Every absolute URL in the metadata below resolves against this, so it has to
    // name a host that answers — see `lib/site.ts`.
    metadataBase: SITE_URL,
    title: siteTitle((await loadHomeView()).repoName),
    description: SITE_DESCRIPTION,
    // What a page that names no preview of its own still gets, the 404 among
    // them. Every published page names one through `lib/share.ts`.
    openGraph: { ...SITE_OPEN_GRAPH, images: SITE_SHARE_IMAGES },
    twitter: { card: 'summary_large_image', images: SITE_SHARE_IMAGES },
    // Which release, and which commit, is being served. `other` merges by name
    // down the segments, so every page carries both unless it names one itself.
    other: releaseTags(CENSUS_VERSION, process.env.VERCEL_GIT_COMMIT_SHA),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [view, look] = await Promise.all([loadHomeView(), loadLook()]);

  return (
    // The script below sets `data-theme` on this element before React sees the
    // document, so the server's markup and the hydrated DOM disagree by design.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Another repository's tokens and faces, over the design system's own
            (`lib/look.ts`). React hoists the imported stylesheets above every
            child of <head>, so this comes after them and wins the cascade.
            Absent unless CENSUS_DATA_DIR names a look: the build never sets it. */}
        {look !== null && <style dangerouslySetInnerHTML={{ __html: look }} />}
      </head>
      {/* A browser extension can write on <body> before React sees the document:
          Grammarly adds two `data-` attributes, and `next dev` reported each load
          as a mismatch. This excuses the attributes and text of <body> itself,
          one level deep: a mismatch in the page below it is still reported. */}
      <body suppressHydrationWarning>
        {/* One frame for every page, which reads the address to know which:
            the prerendered frame already names the page's dimension and its
            category (`components/Filtered.tsx`). Only what the frame reads crosses
            to the browser: the overview, which the home page draws, stays here. */}
        <FilteredFrame view={shellViewOf(view)} release={releaseOf(view.githubHref)}>
          {children}
        </FilteredFrame>

        {/* Production deployments only. The package's own detection keys off
            NODE_ENV, which reads "production" on every preview build too — so
            without this, each login-protected preview would report the reviewer
            clicking through it into the same dataset as the live census.

            Same gate apps/blog, apps/manual and apps/visual-diff-ui use, and the
            reasoning it rests on is measured once for all of them in
            Docs/DevOps/Web Analytics rather than restated here. The short of it:
            what the gate withholds is the component, not a <script> — no build's
            HTML carries the beacon's tag, because the package appends it in an
            effect. Read the network log, not the markup, when checking whether
            this works. */}
        {process.env.VERCEL_ENV === 'production' && <SiteAnalytics />}
      </body>
    </html>
  );
}
