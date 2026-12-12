import type { Product } from '@gate/manual-kit';

import { TOUR, TOUR_LEAD, TOUR_TITLE } from '@/content/tour';
import { MANUAL_PAGES, TOUR_SLUG, type ManualSlug } from '@/lib/allowlist';
import { CONSOLE_URL } from '@/lib/site';

/**
 * The visual-diff console, as the product this manual is the manual of: its
 * reference pages and its one tour, read from where they already live, so this
 * names them and renders nothing of its own.
 *
 * `cn` is the console's compare ask. It is listed so a tour address carrying
 * one is refused: the parameter is a press, not a position.
 */
export const PRODUCT: Product<'visual-diff', ManualSlug, typeof TOUR_SLUG> = {
  slug: 'visual-diff',
  liveUrl: CONSOLE_URL,
  asks: ['cn'],
  pages: MANUAL_PAGES,
  tours: [{ slug: TOUR_SLUG, title: TOUR_TITLE, lede: TOUR_LEAD, steps: TOUR }],
};
