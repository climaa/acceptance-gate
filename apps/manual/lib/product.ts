import type { Product } from '@gate/manual-kit';

// Relative, not through `@/`: the `docs` lane (apps/e2e/docs/stills.spec.ts)
// imports this module from outside the app, and Playwright's loader does not
// apply the app's path alias to a module it loads as CommonJS from an ES one.
import { INDEX_LEAD } from '../content/intros';
import { TOUR, TOUR_TITLE, TOUR_VIDEO, tourTask } from '../content/tour';
import { MANUAL_PAGES, TOUR_SLUG, type ManualSlug } from './allowlist';
import { CONSOLE_URL, SITE_TITLE } from './site';

/**
 * The visual-diff console, as the product this manual is the manual of: its
 * reference pages and its one tour, read from where they already live, so this
 * names them and renders nothing of its own.
 *
 * `promise` is the index lead, the cover's one line; the tour's `task` is its
 * steps' titles in one sentence, the tour card's body. The parent
 * publishes English only. Stills are taken at the web's 1280 × 820.
 *
 * `cn` is the console's compare ask. It is listed so a tour address carrying
 * one is refused: the parameter is a press, not a position.
 */
export const PRODUCT: Product<ManualSlug, typeof TOUR_SLUG> = {
  slug: 'visual-diff',
  title: SITE_TITLE,
  promise: INDEX_LEAD[0],
  locales: ['en'],
  liveUrl: CONSOLE_URL,
  stillViewport: { width: 1280, height: 820 },
  asks: ['cn'],
  pages: MANUAL_PAGES,
  tours: [
    {
      slug: TOUR_SLUG,
      title: TOUR_TITLE,
      task: tourTask(TOUR),
      steps: TOUR,
      video: { youtube: TOUR_VIDEO.youtube },
    },
  ],
};
