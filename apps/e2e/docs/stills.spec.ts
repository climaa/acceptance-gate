import { createRequire } from 'node:module';

import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import sharp from 'sharp';

import {
  calloutNumber,
  stillId,
  type CalloutTarget,
  type Product,
  type Still,
  type StillBox,
  type StillCallout,
  type StillsManifest,
  type Theme,
  type Tour,
  type TourStep,
} from '@gate/manual-kit';

import { PRODUCT } from '../../manual/lib/product';
import { STILLS_BUDGET_BYTES } from '../../manual/lib/stills-budget';
import {
  LaneError,
  clipBox,
  shownBox,
  stillScroll,
  type ScrollBounds,
  type ShownColumns,
  stillArea,
  laneRefusals,
  mergeStills,
  readLaneRequest,
  readManifest,
  roundBox,
  selectTours,
  settledProblems,
  stillFile,
  stillLine,
  targetProblem,
  totalLine,
  writeLane,
  type PageState,
  type Taken,
} from '../support/stills-lane';
import { FIXTURE_PRODUCT } from './fixture-product';

/**
 * The `docs` lane: for each tour step with a `path`, open that address on the
 * product's still world and photograph it, light then dark. It does not replay
 * the anchoring scenario — the scenario vouches for the behaviour at merge; the
 * still shows the reader's world. Run by `pnpm manual:stills`, never by the gate.
 */

const PRODUCTS: readonly Product[] = [PRODUCT, FIXTURE_PRODUCT];

/** Every still shows this moment, so a relative date reads the same each run. */
const FIXED_TIME = new Date('2026-12-01T12:00:00Z');

const SETTLE_TIMEOUT_MS = 15_000;

const require = createRequire(import.meta.url);
// sharp's `exports` hides its package.json; it reports its own version instead.
const PLAYWRIGHT_VERSION = (
  require('@playwright/test/package.json') as { version: string }
).version;
const SHARP_VERSION = sharp.versions.sharp ?? 'unknown';

function locate(page: Page, target: CalloutTarget): Locator {
  return 'testId' in target
    ? page.getByTestId(target.testId)
    : page.getByRole(target.role as Parameters<Page['getByRole']>[0], {
        name: target.name,
        ...(target.exact ? { exact: true } : {}),
      });
}

// The page's fetch and XHR requests not yet answered. A fetch on mount that marks
// nothing busy, such as the console's `GET /api/stories`, draws its empty answer
// until it lands: without this the light still of the console's first step
// showed "no Storybook build" and the dark one the filter list.
const OPEN_REQUESTS = new WeakMap<Page, Set<Request>>();

function trackRequests(page: Page): void {
  const open = new Set<Request>();
  const done = (request: Request) => open.delete(request);

  page.on('request', (request) => {
    if (['fetch', 'xhr'].includes(request.resourceType())) open.add(request);
  });
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  OPEN_REQUESTS.set(page, open);
}

function inFlight(page: Page): string[] {
  return [...(OPEN_REQUESTS.get(page) ?? [])].map(
    (request) => new URL(request.url()).pathname,
  );
}

async function pageState(page: Page, path: string, ok: boolean): Promise<PageState> {
  const at = new URL(page.url());
  const dom = await page.evaluate(async () => {
    await document.fonts.ready;
    const active = document.activeElement;

    return {
      skeletons: document.querySelectorAll('.ds-skeleton').length,
      busy: document.querySelectorAll('[aria-busy="true"]').length,
      fontsReady: document.fonts.status === 'loaded',
      focused: active !== null && active !== document.body,
    };
  });

  // The console may carry an address on (a `?story=` link opens its comparison
  // at `…/compare/<key>`), so the address is reached when the page answered
  // and still sits under the path it was asked for.
  return {
    reached: ok && at.pathname.startsWith(new URL(path, at).pathname),
    inFlight: inFlight(page),
    ...dom,
  };
}

async function settle(
  page: Page,
  where: string,
  path: string,
  ok: boolean,
): Promise<void> {
  const deadline = Date.now() + SETTLE_TIMEOUT_MS;
  await clearFocus(page);
  let problems = settledProblems(await pageState(page, path, ok));

  while (problems.length > 0 && Date.now() < deadline) {
    await page.waitForTimeout(100);
    await clearFocus(page);
    problems = settledProblems(await pageState(page, path, ok));
  }

  if (problems.length > 0) {
    throw new LaneError(
      `${where} never settled at ${page.url()}: ${problems.join('; ')}.`,
    );
  }
}

/** The theme toggle `packages/ui`'s headers draw, one per page. */
const THEME_TOGGLE = 'button.ds-theme-toggle';

/** The key the console's pre-paint script reads its theme from
 *  (`packages/ui`'s `THEME_STORAGE_KEY`; this workspace does not depend on it). */
const THEME_STORAGE_KEY = 'gate-theme';

/**
 * The theme, without a reload: the console's `[data-theme]`, which its tokens
 * read.
 *
 * A page with a theme toggle is switched by that toggle, as a reader would: it
 * reads `[data-theme]` once, when it mounts, so writing the attribute behind its
 * back left it drawn off on a dark page, and a reader's first click would have
 * changed nothing. Every step loads light (the test clears the stored theme
 * before each document's scripts run), so the toggle and the page agree from the
 * start. The click is the element's own, not the mouse's, so no hover or focus is
 * drawn. A page without a toggle has its attribute written, light as its absence.
 */
async function setTheme(page: Page, theme: Theme): Promise<void> {
  const toggle = page.locator(THEME_TOGGLE);
  const dark = theme === 'dark';

  if ((await toggle.count()) === 0) {
    await page.evaluate((value) => {
      if (value) document.documentElement.dataset.theme = 'dark';
      else delete document.documentElement.dataset.theme;
    }, dark);

    return;
  }

  if ((await toggle.getAttribute('aria-pressed')) !== String(dark)) {
    await toggle.evaluate((element: HTMLElement) => element.click());
  }

  await expect(toggle).toHaveAttribute('aria-pressed', String(dark));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.theme === 'dark'))
    .toBe(dark);
}

/** The columns each ancestor of `element` that clips sideways shows, in
 *  viewport coordinates. Runs in the page. */
function shownColumns(element: Element): ShownColumns[] {
  const columns: ShownColumns[] = [];

  for (let node = element.parentElement; node; node = node.parentElement) {
    if (getComputedStyle(node).overflowX !== 'visible') {
      const left = node.getBoundingClientRect().left + node.clientLeft;
      columns.push({ left, right: left + node.clientWidth });
    }
  }

  return columns;
}

/** Each callout's box, cut to what its sideways-clipping ancestors show. */
async function boxes(locators: readonly Locator[]): Promise<StillBox[]> {
  return Promise.all(
    locators.map(async (locator) => {
      const box = await locator.boundingBox();
      const columns = await locator.evaluate(shownColumns);

      return shownBox(roundBox(box ?? { x: 0, y: 0, width: 0, height: 0 }), columns);
    }),
  );
}

/**
 * Scrolls `element` into view down the page and never sideways: every
 * ancestor's column is put back where it was, so a table wider than its card
 * stays at its first column, as the reader finds it. Runs in the page.
 */
function scrollIntoViewDown(element: Element): void {
  const across: [Element, number][] = [];

  for (let node = element.parentElement; node; node = node.parentElement) {
    across.push([node, node.scrollLeft]);
  }
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  for (const [node, left] of across) node.scrollLeft = left;
}

const numbered = (measured: readonly StillBox[]): StillCallout[] =>
  measured.map((box, index) => ({ n: calloutNumber(index), box }));

async function found(page: Page, where: string, step: TourStep): Promise<Locator[]> {
  const locators = step.callouts.map((callout) => locate(page, callout.target));
  const counts = await Promise.all(locators.map((locator) => locator.count()));
  const problems = step.callouts.flatMap((callout, index) => {
    const problem = targetProblem(
      where,
      calloutNumber(index),
      callout.target,
      counts[index] ?? 0,
    );

    return problem === undefined ? [] : [problem];
  });

  if (problems.length > 0) throw new LaneError(problems.join('\n'));

  return locators;
}

/** The viewport rows the nearest scrolling ancestor of `element` shows, or the
 *  window's. Runs in the page. */
function scrollingBounds(element: Element): ScrollBounds {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.top + node.clientHeight, window: false };
    }
  }
  return { top: 0, bottom: window.innerHeight, window: true };
}

/** Scrolls what scrolls `element` — its nearest scrolling ancestor, or the
 *  window — down by `distance` CSS px. Runs in the page. */
function scrollContentBy(element: Element, distance: number): void {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) {
      node.scrollBy(0, distance);
      return;
    }
  }
  window.scrollBy(0, distance);
}

/**
 * Brings the step's callouts into the still, and says how to cut each box to
 * what the still shows. The page scrolls only as far as the lowest callout
 * needs, through whatever scrolls it — the window, or a dialog's or a screen's
 * own body, which `window.scrollTo` would never move (`stillArea`). Callouts
 * taller together than that area are shown by their corners (`stillScroll`).
 * §5.3's validator then refuses any box still outside the viewport.
 */
async function scrollToCallouts(
  where: string,
  locators: readonly Locator[],
  viewport: { width: number; height: number },
): Promise<(box: StillBox, index: number) => StillBox> {
  const bounds = await Promise.all(
    locators.map((locator) => locator.evaluate(scrollingBounds)),
  );
  const { area, moves } = stillArea(bounds, viewport);
  const measured = await boxes(locators);
  const moving = locators.filter((_, index) => moves[index]);
  const plan = stillScroll(
    measured.filter((_, index) => moves[index]),
    area,
  );

  if (plan === undefined) {
    throw new LaneError(
      `${where}: its callouts together are taller than the still, and their corners do not fit in it together.`,
    );
  }
  if (plan.scroll === 'lowest') {
    const bottoms = measured.map((box, index) =>
      moves[index] ? box.y + box.height : -Infinity,
    );
    const lowest = locators[bottoms.indexOf(Math.max(...bottoms))] as Locator;
    await lowest.evaluate(scrollIntoViewDown);
  }
  if (plan.scroll === 'by' && plan.by > 0) {
    await (moving[0] as Locator).evaluate(scrollContentBy, plan.by);
  }

  const whole = { top: 0, bottom: viewport.height, width: viewport.width };
  return (box, index) => clipBox(box, moves[index] ? area : whole);
}

const webp = (png: Buffer) => sharp(png).webp({ lossless: true, effort: 6 }).toBuffer();

/**
 * Gives focus back to the body. A dialog focuses its close button on open, and
 * a still is a picture of the page, not of where a keyboard would be: no
 * element draws its focus ring in either theme.
 */
async function clearFocus(page: Page): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement;

    if (active instanceof HTMLElement && active !== document.body) active.blur();
  });
}

async function shoot(page: Page): Promise<Buffer> {
  await clearFocus(page);

  return webp(await page.screenshot({ animations: 'disabled' }));
}

async function takeStep(
  page: Page,
  product: Product,
  tour: Tour,
  index: number,
  path: string,
): Promise<Taken> {
  const step = tour.steps[index] as TourStep;
  const where = `Tour "${tour.slug}", step ${index + 1} "${step.title}"`;
  const { width, height } = product.stillViewport;
  const locale = product.locales[0];

  const response = await page.goto(path);
  await setTheme(page, 'light');
  await settle(page, where, path, (response?.status() ?? 0) < 400);
  const locators = await found(page, where, step);
  const shown = await scrollToCallouts(where, locators, { width, height });
  const seen = async () => (await boxes(locators)).map(shown);
  const light = numbered(await seen());
  const lightImage = await shoot(page);

  await setTheme(page, 'dark');
  await settle(page, where, path, true);
  const dark = numbered(await seen());
  const darkImage = await shoot(page);

  const still: Still = {
    id: stillId(tour, index),
    locale,
    path,
    viewport: { width, height },
    files: {
      light: stillFile(product, tour, index, locale, 'light'),
      dark: stillFile(product, tour, index, locale, 'dark'),
    },
    bytes: { light: lightImage.length, dark: darkImage.length },
    callouts: light,
  };

  return { still, dark, images: { light: lightImage, dark: darkImage } };
}

test('take the stills', async ({ page }) => {
  const request = readLaneRequest(process.env);
  const { product, tours } = selectTours(PRODUCTS, request);
  const taken: Taken[] = [];

  trackRequests(page);
  // Every step loads light: the last step's dark still left the toggle's choice
  // in storage, and the toggle, not the lane, switches it from there (setTheme).
  await page.addInitScript((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Storage refused (an opaque origin): nothing is stored to clear.
    }
  }, THEME_STORAGE_KEY);
  await page.clock.setFixedTime(FIXED_TIME);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  for (const tour of tours) {
    for (const [index, step] of tour.steps.entries()) {
      if (step.path === undefined) continue;

      const one = await takeStep(page, product, tour, index, step.path);
      console.log(stillLine(one.still));
      taken.push(one);
    }
  }

  const stills = mergeStills(
    readManifest(request.outRoot, product.slug),
    taken.map((one) => one.still),
    tours,
  );
  const manifest: StillsManifest = {
    schema: 1,
    product: product.slug,
    takenAt: new Date().toISOString(),
    commit: request.commit,
    world: 'sample',
    tools: { playwright: PLAYWRIGHT_VERSION, sharp: SHARP_VERSION },
    stills,
  };
  const refusals = laneRefusals(product, manifest, taken, STILLS_BUDGET_BYTES);
  const written = writeLane(request.outRoot, manifest, taken, refusals);

  console.log(totalLine(stills, STILLS_BUDGET_BYTES));
  console.log(`wrote ${written.length} files under ${request.outRoot}`);
  expect(written.length).toBe(taken.length * 2 + 1);
});
