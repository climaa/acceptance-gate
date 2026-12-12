import { cache } from 'react';

import { resolveStep, type AnchorSource, type ResolvedTourStep } from '@gate/manual-kit';

import { TOUR, type TourStep } from '@/content/tour';
import { findManualPage } from '@/lib/allowlist';
import { parseManualPage } from '@/lib/features';
import { CONSOLE_URL } from '@/lib/site';

/**
 * The published page a step's slug names, parsed — or `undefined` when the
 * allowlist does not publish it. `resolveStep` refuses that case by name.
 *
 * `parseManualPage` is the same parse the reference pages are built from, so a
 * step's rendered Gherkin is the `.feature` file's, read at build time: it
 * cannot drift for the reason those pages cannot.
 */
export function anchorSource(slug: string): AnchorSource | undefined {
  const page = findManualPage(slug);

  return page && { featurePath: page.featurePath, feature: parseManualPage(page) };
}

/**
 * Every step, in authored order, each joined to the scenario that vouches for
 * it. `app/start/page.tsx` calls this during the build, so a scenario renamed
 * or deleted stops the build (`resolveStep` says why).
 */
export const resolveTour = cache((): readonly ResolvedTourStep<TourStep>[] =>
  TOUR.map((step) => resolveStep(step, anchorSource(step.slug), CONSOLE_URL)),
);
