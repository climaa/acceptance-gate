// The words the redirects accept are the measurement's own (`lib/measurement.ts`),
// the lists the pages and the frame (`lib/home.ts`) are built from, so a
// dimension or a category added there is redirected here without a second edit.
// Node loads the `.ts` module through type stripping, as the measure step does.
import { CATEGORIES, DIMENSIONS } from './lib/measurement.ts';

const DIMENSION = DIMENSIONS.join('|');
const CATEGORY = CATEGORIES.join('|');

/** `/?dimension=<d>` → `/dimension/<d>`; any other value is not a dimension and stays home. */
export const DIMENSION_QUERY_REDIRECT = {
  source: '/',
  has: [
    {
      type: 'query',
      key: 'dimension',
      value: `(?<dimension>${DIMENSION})`,
    },
  ],
  destination: '/dimension/:dimension',
  permanent: false,
};

const CATEGORY_QUERY = [
  { type: 'query', key: 'category', value: `(?<category>${CATEGORY})` },
];

/**
 * `?category=<c>` → the category's page, on the home and on a dimension's page;
 * any other value is not a category and stays. After the dimension's redirect,
 * so `/?dimension=code&category=apps` arrives in two steps.
 */
export const CATEGORY_QUERY_REDIRECTS = [
  {
    source: '/',
    has: CATEGORY_QUERY,
    destination: '/category/:category',
    permanent: false,
  },
  {
    source: `/dimension/:dimension(${DIMENSION})`,
    has: CATEGORY_QUERY,
    destination: '/dimension/:dimension/category/:category',
    permanent: false,
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // A second `next dev` beside the first needs its own directory: Next 16 keeps
  // the dev server's lock at `<distDir>/dev/lock` and refuses a second server on
  // the same one. `CENSUS_DIST_DIR=.next-landing-lab` beside
  // `CENSUS_DATA_DIR=<dir>` serves another checkout's measurement on another
  // port (`lib/committed.ts`). Unset, as on every build, it is Next's default.
  distDir: process.env.CENSUS_DIST_DIR || '.next',
  // The dev server's badge sits bottom-left by default, on top of the version at
  // the sidebar's foot. `next dev` only; a build draws no badge.
  devIndicators: { position: 'bottom-right' },
  // Next 16 blocks dev resources (chunks, HMR) requested from any host but
  // localhost, so a console opened from another machine on the network renders
  // its HTML and never hydrates. `CENSUS_DEV_ORIGINS` is a comma-separated list
  // of hosts to let through; unset, the default stands. It only touches
  // `next dev`: a build ignores it.
  allowedDevOrigins: (process.env.CENSUS_DEV_ORIGINS ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean),
  // Every route prerenders, and this flag makes that a build-time check rather
  // than an assumption: the pages are built from `measurement.json` and
  // `history.json`, read on the builder through `lib/committed.ts`, and a route
  // that went dynamic would read them in a function bundle that does not ship
  // them. The same reasoning apps/manual records for its `.feature` files.
  cacheComponents: true,
  // Deliberately NOT `typedRoutes`: the design system's `Link` collapses
  // next/link's route type parameter to `unknown` (apps/visual-diff-ui records
  // why at length), so the flag could only be satisfied with casts.
  // The design system and the logger ship as uncompiled TypeScript.
  transpilePackages: ['@gate/logger', '@gate/next-kit', '@gate/ui', '@gate/ui-extend'],
  env: {
    // Defined even when unset, so a build with no DSN drops the browser's SDK
    // instead of shipping it to every reader: apps/blog/next.config.mjs has why.
    NEXT_PUBLIC_BUGSINK_DSN: process.env.NEXT_PUBLIC_BUGSINK_DSN ?? '',
    // The commit the root layout states (`app-commit`), fixed when the build runs: a
    // page rendered again later would otherwise read it off the server's environment,
    // and name whatever that holds. Unset is `''`, which prints no tag.
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
  },
  // The pages regenerate about daily (app/home-view.ts) and re-read the files
  // when it does, off a path no bundler can follow, so name them. The site card
  // reads the display face with `readFile` the same way: named so the function
  // ships the bytes if the card ever renders on demand, instead of 500ing —
  // apps/blog learnt it (#495).
  outputFileTracingIncludes: {
    '/': ['./measurement.json', './history.json'],
    '/dimension/[dimension]': ['./measurement.json', './history.json'],
    '/dimension/health/dead-code': ['./measurement.json', './history.json'],
    '/dimension/health/dead-code/[kind]': ['./measurement.json', './history.json'],
    '/dimension/health/styling': ['./measurement.json', './history.json'],
    '/dimension/health/styling/[kind]': ['./measurement.json', './history.json'],
    '/category/[category]': ['./measurement.json', './history.json'],
    '/dimension/[dimension]/category/[category]': [
      './measurement.json',
      './history.json',
    ],
    '/[workspace]': ['./measurement.json'],
    '/sitemap.xml': ['./measurement.json'],
    '/og/site.png': ['../../packages/ui-extend/src/fonts/og/Fraunces9pt-SemiBold.ttf'],
  },
  experimental: {
    optimizePackageImports: ['@gate/ui', '@gate/ui-extend'],
  },
  // A dimension used to be `/?dimension=<d>` and a category `?category=<c>`;
  // each is a page of its own now, and an address shared before the move still
  // arrives. Temporary, so no browser keeps the old one for good.
  redirects: async () => [DIMENSION_QUERY_REDIRECT, ...CATEGORY_QUERY_REDIRECTS],
};

export default nextConfig;
