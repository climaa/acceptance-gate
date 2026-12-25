import type { Page } from '@gate/manual-kit';

/** The URL segment for each published page, and the key everything joins on. */
export type ManualSlug = 'console' | 'report' | 'sample';

/**
 * A published reference page: `@gate/manual-kit`'s `Page`, narrowed to this
 * manual's slugs. `featurePath` is resolved in `lib/features.ts`, written from
 * the repository root so it reads the same here as in a `git grep`.
 *
 * `expectedScenarios` is pinned, and asserted by exact equality in
 * `__tests__/sync.test.ts`. It is the one number a human maintains, and it is
 * what makes the manual fail rather than drift: a scenario added or deleted
 * flows straight through to the published page, and the pin turns that into a
 * red build so somebody decides whether the prose around it still holds.
 * `apps/e2e/scripts/suite-integrity.mjs` pins the suite's total the same way;
 * it is deliberately not extended to these, which are documentation's concern.
 */
export type ManualPage = Page<ManualSlug>;

/**
 * The published features, in page order. Array order is page order — a separate
 * ordering field would be a second thing to keep in step with this one.
 *
 * Per-file rather than a `@manual` tag inside the features themselves: which
 * scenarios get published is documentation's business, and tagging would put it
 * inside files that are product requirements and stop-and-ask to edit.
 *
 * `visual-diff-a11y.feature` is deliberately absent. It is a quality gate rather
 * than something a reader does, which is also what keeps this list per-file
 * instead of per-scenario.
 */
export const MANUAL_PAGES: readonly ManualPage[] = [
  {
    slug: 'console',
    featurePath: 'apps/e2e/features/acceptance/visual-diff-console.feature',
    title: 'Visual-diff console',
    expectedScenarios: 9,
  },
  {
    slug: 'report',
    featurePath: 'apps/e2e/features/acceptance/visual-diff-report.feature',
    title: 'Visual-diff report',
    expectedScenarios: 15,
  },
  {
    slug: 'sample',
    featurePath: 'apps/e2e/features/acceptance/visual-diff-sample.feature',
    title: 'Sample mode',
    expectedScenarios: 5,
  },
];

/**
 * The on-boarding tour's slug, which is not a feature page.
 *
 * `MANUAL_PAGES` is the generated lane — one entry per published `.feature` —
 * and `/start` belongs to neither that lane nor its guards: it has no source
 * file to parse and no scenario count to pin. It is written here anyway,
 * because the proxy below has to know it, and a second list of addresses kept
 * somewhere else is how a working page comes to be answered with a 404.
 */
export const TOUR_SLUG = 'start';

/**
 * Every page address this app answers, as the full route a reader types.
 *
 * The proxy's allowlist. It was `findManualPage` alone, which was exactly right
 * while every page came from a feature file and became a silent trap the moment
 * one did not: `/start` renders perfectly and was still rewritten to
 * `/_not-found` under a 404, because the check that let addresses through had
 * never heard of it.
 *
 * Full routes rather than first segments. A list of slugs vouches for anything
 * under them, so the first two-segment dynamic route would stream and answer
 * `200` on a miss under a slug it knew. A route this app adds is listed here in
 * the same PR, or the proxy answers it with a 404.
 */
export const PUBLISHED_ROUTES: ReadonlySet<string> = new Set([
  '/',
  ...MANUAL_PAGES.map((page) => `/${page.slug}`),
  `/${TOUR_SLUG}`,
]);

export function findManualPage(slug: string): ManualPage | undefined {
  return MANUAL_PAGES.find((page) => page.slug === slug);
}
