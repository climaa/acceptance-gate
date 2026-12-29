// @ts-check
//
// What this repository tells the differ about itself. `packages/visual-diff` is a core
// package: every repository of the family keeps the same copy, and this is the one file
// of it that is each repository's own. A value belongs here only when two repositories
// answer it differently; every rule, and every value they share, is in `policy.mjs`,
// which re-exports what a reader needs so that nothing outside the package imports this.
//
// Zero-import and side-effect free, for the reason `policy.mjs` is: Storybook's
// `preview.tsx` loads it through Vite.

/** The app directories whose stories are `screens`, named one by one rather than
 *  matched as every app's `app/`: every app that serves web routes, one section
 *  each (designs/STANDARD.md, "Every route is a screen"). Here the console comes
 *  first, because in this repository it is the product; the blog, the manual
 *  and census follow, and last the Storybook, which serves no route: what its docs
 *  pages draw with. A child lists its own apps and captures its console review-only,
 *  since there it is the tool rather than the thing shot.
 *  @type {readonly (readonly string[])[]} */
export const APP_ROOTS = [
  ['apps', 'visual-diff-ui', 'app'],
  ['apps', 'blog', 'app'],
  ['apps', 'manual', 'app'],
  ['apps', 'census', 'app'],
  ['apps', 'storybook', '_screens'],
];

/** The locales a `LOCALES_TAG` story is captured in, as the language subtags
 *  the Storybook `LOCALE_GLOBAL` takes. This repository ships English only, so
 *  the axis is declared and inert here: no story is listed, and a child with
 *  translated UI lists its own locales (torn: `en`, `es`). Lowercase letters only, so
 *  a key still splits back into its fields on `KEY_SEPARATOR`.
 *  @type {readonly string[]} */
export const LOCALES = ['en'];

/** The looks captured only when a person asks for one from `apps/visual-diff-ui`, by the
 *  `data-theme` they set: shot on request, compared against nothing committed, and
 *  refused by `accept`. None here; a repository whose readers choose among more looks
 *  than light and dark lists the rest, and its baselines stay light and dark alone.
 *  @type {readonly string[]} */
export const REVIEW_THEMES = [];

/**
 * Every Storybook the differ reads, and how the console links to its stories.
 *
 * `static` is the build, repo-root-relative. `devPort` is where its dev server
 * listens: the console's dev link joins it to the page's own hostname, so a
 * reviewer reaching the console from another device lands on the same machine.
 * `published` is the deployed build's origin; a root without one gets no
 * published link, since sending its stories to another Storybook's build opens a
 * story that is not there. `globals` are appended after `colorScheme:` to every
 * link into the root (a native Storybook's `viewport.value:mobile2`).
 * `idPrefix` claims the story ids that start with it; the first root owns every
 * id no other root claims, as a variant naming no build is the first build's.
 * One here; a child with a native Storybook lists its build second.
 * @type {readonly { static: string, devPort: number, published?: string,
 *                   globals?: readonly string[], idPrefix?: string }[]}
 */
export const STORYBOOKS = [
  {
    static: 'apps/storybook/storybook-static',
    devPort: 6006,
    published: 'https://storybook.carloslima.dev',
  },
];

/** Total budget for the committed baseline set. Baselines live in git forever, so the
 *  ceiling is on the whole directory. 15 MB since every route became a screen
 *  (designs/STANDARD.md): the console's, the blog's and the manual's pages, each a page
 *  tall at both viewports in both themes, came to 14.4 MB, where the four
 *  design-system tiers fit in under 3 MB. The next screen raises it on purpose.
 *  32 MB for census (`apps/census`): its 24 screen PNGs and 64 new tier baselines were
 *  projected from their drawn tiles against the console's committed screens, at most
 *  15.7 MB and 1.3 MB beside the set's 14.4 MB. The bound is the densest console
 *  page's bytes per pixel over every census screen, so the real captures should land
 *  under it; when they do, the census home's PR lowers this to what they measure.
 *  36 MB for census's `home--summary-open`: the home again, its Summary opened, four
 *  more page-tall PNGs (about 4.2 MB, as `home--sample`'s four weigh) over 29.5 MB.
 *  38 MB for the manual's `/start` with each tour step's still: its four screens grew
 *  from 2202 to 6062 px desktop and 3195 to 4497 px mobile, five photographs of the
 *  console each, and measured 3.5 MB together in the pinned container, taking the set
 *  from 33.6 to 36.1 MB.
 *  40 MB for the manual's fixture stills drawing in their stories: StillFigure, TourCard,
 *  TourStep and Player had photographed an empty frame (the story handed `<img>` the
 *  import's object, not its `src`), and their twenty-two variants, with Player's four
 *  silent ones, now hold a photograph of the console each. Measured in the pinned
 *  container at 39.4 MB; StillFigure's and Player's twelve took it from 37.6 MB.
 *  43 MB for census's `workspace--layout-shift`, 1280 × 5816 and 390 × 8005: its four
 *  PNGs and the fourteen of the bar it draws, `ShiftBar`, measured 2.6 MB together in the
 *  pinned container, taking the set from 39.8 to 42.4 MB.
 *  45 MB for census's dead code pages: four screens (`sample`, `none`, `exports`,
 *  `files`) at both viewports in both themes, and the pie they draw, measured 1.7 MB
 *  together in the pinned container, taking the set from 42.4 to 44.2 MB.
 *  47 MB for census's styling health pages: four screens (`sample`, `duplicate-blocks`,
 *  `complex-selectors`, `unused-classes`) at both viewports in both themes, measured
 *  1.7 MB together in the pinned container, taking the set from 44.2 to 45.9 MB.
 *  50 MB for census's `workspace--metadata`, 1280 × 5132 and 390 × 6565: its four PNGs
 *  measured 2.2 MB together in the pinned container, taking the set from 46.7 to 49.0 MB.
 *  53 MB for census's `workspace--web-vitals`, 1280 × 6864 and 390 × 10251, the Layout
 *  shift screen with a second bar a route: its four PNGs measured 3.4 MB together in the
 *  pinned container, taking the set from 49.0 to 52.4 MB.
 *  55 MB for census's `workspace--allowed-exceptions`: its four PNGs measured 1.7 MB
 *  together in the pinned container, taking the set from 52.4 to 54.1 MB.
 *  @type {number} */
export const BASELINE_BUDGET_BYTES = 55_000_000;

/** Ceiling on one committed baseline. Under the total on purpose: a single PNG this
 *  large is a story rendering something it should not — a whole page shot as an atom,
 *  a photograph inlined into a fixture — and the corpus budget would not catch it until
 *  ten more had landed beside it. 1.3 MB since census's home screen is 1280 × 8354
 *  desktop and 390 × 11959 mobile, twice the tallest page baselined before it: projected
 *  at 0.47–1.22 MB a PNG, where the largest committed baseline was 466 KB. Still far
 *  over anything a component renders (the largest tier baseline is 65 KB), so a story
 *  shooting a whole page is still caught. 1.6 MB since the manual's `/start` shows each
 *  tour step's still: 1280 × 6062 desktop holds five photographs of the console, and
 *  measured 1.40 MB dark and 1.28 MB light in the pinned container, the first committed
 *  baseline past 1.3 MB.
 *
 *  One number for every tier, or one per tier for a repository whose screens weigh far
 *  more than its components.
 *  @type {number | Readonly<Record<string, number>>} */
export const BASELINE_PNG_BUDGET_BYTES = 1_600_000;

/** How far apart two colours may be and still be one colour, on pixelmatch's perceptual
 *  scale (OKLab with HyAB since pixelmatch 8, YIQ before it). A repository states what it
 *  measured on its own palette: two light neutrals are far apart in hex and close in
 *  brightness, and one whose palette is made of them needs a smaller number to see a
 *  repaint at all.
 *  @type {number} */
export const PIXEL_THRESHOLD = 0.1;

/** The paddings of this repository's own components that sit off the spacing scale on
 *  purpose, in the shape of `policy.mjs`'s `LEDGER.exempt`, which holds the shared ones.
 *  `authored` is what the class writes when that is not the px in rem: a sum of tokens,
 *  which no single literal spells.
 *  @type {readonly { anchor: string, properties: readonly string[], px: number,
 *                    reason: string, authored?: string }[]} */
export const OWN_LEDGER_EXEMPTIONS = [];
