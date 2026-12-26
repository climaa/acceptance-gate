import { test as base } from '@gate/e2e-kit/fixtures';
import { LinkPreviews } from '@gate/e2e-kit/link-preview';
import type { Response } from '@playwright/test';

import { AboutPage } from '../../pages/about';
import { BlogHomePage } from '../../pages/blog-home';
import { BlogIndexPage } from '../../pages/blog-index';
import { BLOG_PREVIEW_PAGES } from '../../pages/blog-previews';
import { type CensusLayout, CensusPage } from '../../pages/census';
import { ChangelogPage } from '../../pages/changelog';
import { ComparisonModal } from '../../pages/comparison-modal';
import { ConsolePage } from '../../pages/console';
import { Giscus } from '../../pages/giscus';
import { ManualTourPage } from '../../pages/manual';
import { PostPage } from '../../pages/post';
import { ReportPage } from '../../pages/report';
import { SetViewer } from '../../pages/set-viewer';
import { StorybookPage } from '../../pages/storybook';
import { ShotView } from '../../pages/shot-view';

/** What one scenario's steps hand each other — e.g. the title read off the index
 *  before the click that navigates away from it. A plain object, not a return
 *  value: playwright-bdd steps take fixtures, not each other's results. */
export interface ScenarioState {
  articleTitle?: string;
  /** The titles on page 1 of the index, read before a step leaves it. */
  firstPageTitles?: string[];
  /** How many variants were marked reviewed before the step that marks one. */
  reviewedBefore?: number;
  /** Which report an accept scenario is about, when it is not the one the
   *  console's picker opens on. */
  acceptReport?: string;
  /** What a navigation answered with, for the scenarios whose claim is the
   *  status code rather than anything on the page. */
  response?: Response | null;
  /** What each address a scenario requested answered, in the order asked. */
  statuses?: { address: string; status: number | undefined }[];
  /** Which release a changelog scenario is about — read off the page by the step
   *  that selects it, never written into one, so the scenarios survive the next
   *  release. */
  releaseTag?: string;
  /** The workspace a census scenario opened, read off the link it clicked. */
  workspaceName?: string;
  /** How many gaps census's home counted in the dimension a scenario opened from it. */
  gapCount?: number;
  /** The kind of finding a census scenario opened, and how many its row counted. */
  findingKind?: { name: string; count: number };
  /** The variant a census scenario read off a workspace's tile distances. */
  variantKey?: string;
  /** How each census page a scenario opened was laid out, at each width. */
  layouts?: CensusLayout[];
  /** Set by a step that opened a screenshot whose story has no tile on the
   *  board, once the board's tiles have arrived: there is no crop to clear. */
  boardOpensWhole?: boolean;
}

/** Page objects reach the steps as fixtures, never as `new` inside a step: two steps
 *  in one scenario then share the instance instead of building it twice, and a step
 *  file's imports stay the pages it actually drives. Every later scenario extends this
 *  one object. It extends the kit's, which brings `chrome` and the analytics guard.
 *
 *  It lives under `steps/acceptance/` because that is where `bddgen` looks for the
 *  extended `test` instance — the `steps` glob in playwright.config.ts is the only place
 *  it scans, and it names the lane rather than the layer root so these specs can never
 *  bind to the local lane's `test` (whose page objects point at the dev server on 3300). */
export const test = base.extend<{
  about: AboutPage;
  blogHome: BlogHomePage;
  blogIndex: BlogIndexPage;
  census: CensusPage;
  changelog: ChangelogPage;
  giscus: Giscus;
  manualTour: ManualTourPage;
  post: PostPage;
  console: ConsolePage;
  report: ReportPage;
  modal: ComparisonModal;
  shot: ShotView;
  setViewer: SetViewer;
  storybook: StorybookPage;
  scenarioState: ScenarioState;
}>({
  about: async ({ page }, use) => {
    await use(new AboutPage(page));
  },
  blogHome: async ({ page }, use) => {
    await use(new BlogHomePage(page));
  },
  blogIndex: async ({ page }, use) => {
    await use(new BlogIndexPage(page));
  },
  census: async ({ page }, use) => {
    await use(new CensusPage(page));
  },
  changelog: async ({ page }, use) => {
    await use(new ChangelogPage(page));
  },
  giscus: async ({ page }, use) => {
    await use(new Giscus(page));
  },
  linkPreviews: async ({ page }, use) => {
    await use(new LinkPreviews(page, { pages: BLOG_PREVIEW_PAGES }));
  },
  manualTour: async ({ page }, use) => {
    // Before any page loads, so the player's timers run on a clock a step can
    // move: time still flows on its own, and "the tour's full running time
    // passes" jumps it rather than waiting a minute and a half for real.
    await page.clock.install();
    await use(new ManualTourPage(page));
  },
  post: async ({ page }, use) => {
    await use(new PostPage(page));
  },
  console: async ({ page }, use) => {
    await use(new ConsolePage(page));
  },
  report: async ({ page }, use) => {
    await use(new ReportPage(page));
  },
  modal: async ({ page }, use) => {
    await use(new ComparisonModal(page));
  },
  shot: async ({ page }, use) => {
    await use(new ShotView(page));
  },
  setViewer: async ({ page }, use) => {
    await use(new SetViewer(page));
  },
  storybook: async ({ page }, use) => {
    await use(new StorybookPage(page));
  },
  scenarioState: async ({}, use) => {
    await use({});
  },
});
