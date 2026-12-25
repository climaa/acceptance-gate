import { cache } from 'react';

import { resolveStep, type AnchorSource, type ResolvedTourStep } from '@gate/manual-kit';

import { TOUR, type TourStep } from '@/content/tour';
import { MANUAL_PAGES } from '@/lib/allowlist';
import { parseManualPage } from '@/lib/features';
import { CONSOLE_URL } from '@/lib/site';

/** A feature's name, as an anchor writes it: its file name without `.feature`. */
export function featureName(featurePath: string): string {
  return featurePath.slice(featurePath.lastIndexOf('/') + 1).replace(/\.feature$/, '');
}

/**
 * The published page whose feature an anchor names, parsed — or `undefined`
 * when no page publishes it. `resolveStep` refuses that case by name.
 *
 * `parseManualPage` is the same parse the reference pages are built from, so a
 * step's rendered Gherkin is the `.feature` file's, read at build time: it
 * cannot drift for the reason those pages cannot.
 */
export function anchorSource(feature: string): AnchorSource | undefined {
  const page = MANUAL_PAGES.find(
    (candidate) => featureName(candidate.featurePath) === feature,
  );

  return page && { featurePath: page.featurePath, feature: parseManualPage(page) };
}

/**
 * Every step, in authored order, each joined to the scenario that vouches for
 * it. `app/start/page.tsx` calls this during the build, so a scenario renamed
 * or deleted stops the build (`resolveStep` says why).
 */
export const resolveTour = cache((): readonly ResolvedTourStep<TourStep>[] =>
  TOUR.map((step) => resolveStep(step, anchorSource(step.anchor.feature), CONSOLE_URL)),
);
