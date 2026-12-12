import type { IndexScreenProps } from '@/components/IndexScreen';
import { REFERENCE } from '@/content/intros';
import { TOUR_POSTER } from '@/content/screenshots';
import { TOUR, TOUR_SECONDS, TOUR_TITLE, tourTask } from '@/content/tour';
import { TOUR_SLUG } from '@/lib/allowlist';
import { PRODUCT } from '@/lib/product';

/**
 * What `/` shows: the product's title and promise, its one tour as a card (the
 * same title, task and steps `PRODUCT` holds), then its reference pages.
 *
 * Each page's scenario count is its pin, `expectedScenarios`, which
 * `__tests__/sync.test.ts` holds equal to the parsed `.feature` file: a
 * scenario added or removed turns that suite red before the cover can say a
 * stale number. Both of the tour card's ways in lead to `/start`.
 */
export function coverProps(): IndexScreenProps {
  return {
    title: PRODUCT.title,
    promise: PRODUCT.promise,
    tour: {
      poster: TOUR_POSTER,
      title: TOUR_TITLE,
      task: tourTask(TOUR),
      steps: TOUR.length,
      seconds: TOUR_SECONDS,
      href: `/${TOUR_SLUG}`,
    },
    reference: PRODUCT.pages.map((page) => ({
      href: `/${page.slug}`,
      ...REFERENCE[page.slug],
      scenarios: page.expectedScenarios,
    })),
  };
}
