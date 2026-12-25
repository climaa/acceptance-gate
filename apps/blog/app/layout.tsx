import type { Metadata } from 'next';
import { preload } from 'react-dom';
import { BlogFrame } from '@/components/BlogFrame';
import {
  SITE_ALTERNATES,
  SITE_DEFAULT_TITLE,
  SITE_DESCRIPTION,
  SITE_OPEN_GRAPH,
  SITE_URL,
  TITLE_TEMPLATE,
} from '@/lib/site';
import { SITE_SHARE_IMAGE, shareImages } from '@/lib/share';
import { THEME_SCRIPT } from '@/lib/theme';
import { SITE_VERSION } from '@/lib/version';
// Imported for the URL, not the bytes: the bundler emits the same hashed asset
// the design system's `@font-face` already points at, so the preload and the
// stylesheet ask for one file rather than two.
import bodyFace from '@gate/ui-extend/fonts/atkinson-hyperlegible-latin-400-normal.woff2';
import bodyBoldFace from '@gate/ui-extend/fonts/atkinson-hyperlegible-latin-700-normal.woff2';
import displayFace from '@gate/ui-extend/fonts/fraunces-latin-600-normal.woff2';
import { SiteAnalytics } from './site-analytics';
import './globals.css';

/**
 * The faces above the fold on every route: the header's nav (regular) and brand
 * (bold), and the page's first heading (the display face). JetBrains Mono is
 * left out — a code slab is far below the fold, and bandwidth spent on it is
 * bandwidth taken from a face the reader is already waiting on.
 *
 * They are worth preloading because `fonts.css` sets `font-display: block` for
 * capture determinism: text stays invisible until its face arrives, and without
 * this the browser only discovers the face after the stylesheet parses.
 */
const ABOVE_THE_FOLD_FACES = [bodyFace, bodyBoldFace, displayFace];

// `crossorigin` is not optional even same-origin: fonts are fetched in CORS mode
// whatever the origin, and a preload without it lands in a different cache
// partition than the stylesheet's request — so the face downloads twice.
const FONT_PRELOAD = {
  as: 'font',
  type: 'font/woff2',
  crossOrigin: 'anonymous',
} as const;

/** The commit this build was cut from, inlined by `next.config.mjs`. Vercel sets it;
 *  any other build has none, and then the tag is left out rather than printed empty. */
const COMMIT = process.env.VERCEL_GIT_COMMIT_SHA;

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: {
    default: SITE_DEFAULT_TITLE,
    template: TITLE_TEMPLATE,
  },
  description: SITE_DESCRIPTION,
  // What a page that names no preview of its own — the 404 — still carries.
  openGraph: { ...SITE_OPEN_GRAPH, images: shareImages(SITE_SHARE_IMAGE) },
  twitter: { card: 'summary_large_image', images: shareImages(SITE_SHARE_IMAGE) },
  alternates: SITE_ALTERNATES,
  // Which release, and which commit, is being served. `other` merges by name
  // down the segments, so every page carries both unless it names one itself.
  other: {
    'app-version': SITE_VERSION,
    ...(COMMIT ? { 'app-commit': COMMIT } : {}),
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // React hoists these ahead of the stylesheet link it injects, which is the
  // whole point: discovery has to beat the CSS the faces are declared in.
  for (const face of ABOVE_THE_FOLD_FACES) preload(face, FONT_PRELOAD);

  return (
    // The script below sets `data-theme` on this element before React sees the
    // document, so the server's markup and the hydrated DOM disagree by design.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* React hoists the stylesheet link ahead of everything a layout
            renders, so this cannot be written above it. It still resolves the
            theme before the first paint: the parser reaches it while still in
            <head>, and the paint it would otherwise flash through is waiting on
            that same stylesheet. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <BlogFrame>{children}</BlogFrame>

        {/* Production deployments only. The package's own detection keys off
            NODE_ENV, which reads "production" on every preview build too — so
            without this, each login-protected preview would report page views
            into the same dataset as the live site.

            Decided at prerender rather than in the browser, though not in the
            shape that suggests: no build's HTML carries the beacon's <script>,
            because the component builds that element in an effect. What the
            gate withholds is the component itself — a preview's RSC payload
            never names it, so the chunk it sits in is never asked to run.

            Not free on the side that does render it. The component reads
            `useSearchParams`, which under `cacheComponents` bails its own
            Suspense boundary out to client rendering, so production ships a
            deferred boundary and one empty client retry that a preview does
            not. Contained to that boundary — this route still prerenders
            static — but it is the reason the two builds' HTML differs by more
            than the payload line above. */}
        {process.env.VERCEL_ENV === 'production' && <SiteAnalytics />}
      </body>
    </html>
  );
}
