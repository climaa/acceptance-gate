import type { Product } from '@gate/manual-kit';

/**
 * The lane's own dry run: one tour step, one callout, on the console's first
 * screen. `pnpm manual:stills --product stills-fixture --out <dir>` takes it,
 * which proves the lane end to end without touching the real tour's stills.
 * It is no product of this repository and the manual never renders it.
 */
export const FIXTURE_PRODUCT: Product = {
  slug: 'stills-fixture',
  title: 'The docs lane, dry run',
  promise: 'One still, to prove the lane.',
  locales: ['en'],
  stillViewport: { width: 1280, height: 820 },
  asks: [],
  pages: [],
  tours: [
    {
      slug: 'fixture',
      title: 'One step',
      task: 'Take one still.',
      steps: [
        {
          title: 'Open the console',
          lede: 'The console opens on its screenshot sets.',
          anchor: {
            feature: 'visual-diff-console',
            scenario: 'The console lists the screenshot sets',
          },
          path: '/',
          callouts: [
            {
              label: 'Every screenshot set',
              target: { role: 'table', name: 'Screenshot sets' },
            },
          ],
          alt: "The console's list of screenshot sets.",
          narration: 'The console opens on its screenshot sets.',
        },
      ],
    },
  ],
};
