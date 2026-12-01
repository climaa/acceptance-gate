/**
 * Each sample app's `app/` file list, drawn so `routeStates` gives back the
 * sample measurement's route counts: pages under a route group, so the root's
 * error and not-found are inherited, and each own loading beside its page.
 * The blog's route gaps are listed in the sample out of sort order, so only the
 * console and the manual reproduce the measured rows exactly.
 */
export const CONSOLE_FILES = [
  'layout.tsx',
  'error.tsx',
  'not-found.tsx',
  '(console)/page.tsx',
  '(console)/report/[id]/page.tsx',
  '(console)/report/[id]/compare/[key]/page.tsx',
  '(console)/set/[label]/page.tsx',
  '(console)/set/[label]/shot/[key]/page.tsx',
  '(console)/jobs/page.tsx',
  '(console)/jobs/loading.tsx',
  '(console)/sets/page.tsx',
  '(console)/sets/loading.tsx',
  '@modal/(.)shot/page.tsx',
];

export const MANUAL_FILES = [
  'layout.tsx',
  'error.tsx',
  'not-found.tsx',
  '(docs)/page.tsx',
  '(docs)/[slug]/page.tsx',
  '(docs)/start/page.tsx',
];

export const BLOG_FILES = [
  'layout.tsx',
  'error.tsx',
  'not-found.tsx',
  '(site)/page.tsx',
  '(site)/about/page.tsx',
  '(site)/changelog/page.tsx',
  '(site)/tag/[tag]/page.tsx',
  '(site)/[slug]/page.tsx',
  '(site)/archive/page.tsx',
  '(site)/archive/loading.tsx',
  '(site)/archive/[year]/page.tsx',
];
