import { expect } from '@playwright/test';
import { test as base } from 'playwright-bdd';

import { guardAnalytics } from './analytics-guard';
import { Chrome } from './chrome';
import { LinkPreviews } from './link-preview';
import { recordVisits, writeVisits } from './route-visits';

/**
 * The `test` the shared steps are bound to. A suite extends this one, never
 * `playwright-bdd`'s own: bddgen then finds one `test` that holds every fixture a
 * feature needs, the kit's and the suite's.
 *
 * `chrome` and `linkPreviews` are a suite's to replace when its header or its pages
 * are not the default: extend with the same name and a `Chrome` or a `LinkPreviews`
 * of its own.
 */
export const test = base.extend<{
  chrome: Chrome;
  linkPreviews: LinkPreviews;
  analyticsGuard: void;
  routeVisits: void;
}>({
  chrome: async ({ page }, use) => {
    await use(new Chrome(page));
  },
  linkPreviews: async ({ page }, use) => {
    await use(new LinkPreviews(page));
  },
  /** Automatic, so no scenario can forget it: every context the suite opens has
   *  the analytics beacon aborted and the owner's opt-out stored, and a beacon
   *  request that got through anyway fails the scenario — see
   *  `analytics-guard.ts` for why `E2E_BASE_URL` makes this necessary. */
  analyticsGuard: [
    async ({ context }, use) => {
      const leaked = await guardAnalytics(context);
      await use();
      expect(leaked(), 'a Vercel Web Analytics beacon left the browser').toEqual([]);
    },
    { auto: true },
  ],
  /** Automatic too: the pages each scenario opens, left beside the run's results for
   *  census, which names the routes none visits (`route-visits.ts`). */
  routeVisits: [
    async ({ context }, use, testInfo) => {
      const visits = recordVisits(context);
      await use();
      writeVisits(testInfo, visits());
    },
    { auto: true },
  ],
});
