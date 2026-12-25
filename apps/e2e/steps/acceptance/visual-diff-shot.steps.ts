import { type Page, type Response, expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

import { endsWithWord } from '../../pages/comparison-modal';
import { VD_HOSTS } from '../../pages/visual-diff-hosts';
import { test } from './fixtures';

const { Given, When, Then } = createBdd(test);

// Reused steps and their homes — one definition per Gherkin line:
//   "the page has no accessibility violations" → a11y.steps.ts (packages/e2e-kit)
//
// "I unfold the spacing readings" is defined here and read by the comparison's
// scenarios too (visual-diff-tokens.feature).

/** The committed fixture set that carries a ledger beside its Badge — Accent
 *  shots, as a console capture writes one. See apps/visual-diff-ui/fixtures/
 *  README.md, "Token ledgers". */
const CAPTURED_SET = 'main-2026-08-30';

/** The one story these scenarios read, by the title the set viewer groups it
 *  under and the key its desktop light shot is stored as. */
const STORIES: Readonly<Record<string, string>> = {
  'Badge — Accent': 'atoms__desktop__light__atoms-badge--accent',
};

function keyOf(story: string): string {
  const key = STORIES[story];
  if (!key) throw new Error(`no shot is pinned for the story "${story}"`);

  return key;
}

const shotAddress = (label: string, story: string) =>
  `${VD_HOSTS.seeded}/set/${label}/shot/${keyOf(story)}`;

Given('a screenshot set captured from the console is open', async ({ page }) => {
  await page.goto(`${VD_HOSTS.seeded}/set/${CAPTURED_SET}`);
});

Given('the baselines screenshot set is open', async ({ page }) => {
  await page.goto(`${VD_HOSTS.seeded}/set/baselines`);
});

When('I open the {string} desktop light screenshot', async ({ shot }, story: string) => {
  await shot.setLink(story, 'desktop', 'light').click();
  await expect(shot.modal).toBeVisible();
});

// Opened from the set, as a reader does — so the readings arrive folded.
Given('the {string} screenshot is open', async ({ page, shot }, story: string) => {
  await page.goto(`${VD_HOSTS.seeded}/set/${CAPTURED_SET}`);
  await shot.setLink(story, 'desktop', 'light').click();
  await expect(shot.modal).toBeVisible();
});

/** One `/api/designs` answer about a board, by the format it was asked in. */
function boardAnswer(page: Page, board: string, format: string): Promise<Response> {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());

    return (
      url.pathname === '/api/designs' &&
      url.searchParams.get('board') === board &&
      url.searchParams.get('format') === format
    );
  });
}

/**
 * A seeded set's "Badge — Tones" desktop light shot, which no board draws: the
 * atoms board has tiles for other badges, not this one
 * (designs/exports/01-atoms-1.tiles.json), so it opens whole on the atoms
 * board's first page, the one a variant no tile map lists opens on. The
 * seed writes the shot into every seeded set; this is `BASELINE_SET`
 * (visual-diff-console.steps.ts), the newest.
 *
 * The board's tiles reach the view by a request of its own after the shot is
 * open, and until they do it shows the whole board whether or not a tile is
 * coming. So this waits for them: what follows is read off a view that has
 * already decided.
 */
const UNTILED = { set: 'main-2026-08-17', story: 'Badge — Tones', board: '01-atoms-1' };

Given(
  'a screenshot whose story has no tile on the chosen board is open',
  async ({ page, shot, scenarioState }) => {
    await page.goto(`${VD_HOSTS.seeded}/set/${UNTILED.set}`);

    // Both answers a crop is decided from: where the tiles are, and the scale
    // they are cut at. What is left after them is the board image and a canvas.
    const answers = Promise.all(
      ['tiles', 'json'].map((format) => boardAnswer(page, UNTILED.board, format)),
    );
    await shot.setLink(UNTILED.story, 'desktop', 'light').click();
    await expect(shot.modal).toBeVisible();
    for (const answer of await answers) expect(answer.ok()).toBe(true);

    scenarioState.boardOpensWhole = true;
  },
);

When(
  "I load the {string} screenshot's address directly",
  async ({ page }, story: string) => {
    await page.goto(shotAddress(CAPTURED_SET, story));
  },
);

// Both surfaces fold their readings the same way, and only one is ever open.
When('I unfold the spacing readings', async ({ shot, modal }) => {
  await shot.unfold.or(modal.unfold).click();
});

// The board opens cropped to the story's tile, and a crop is read zoomed in:
// the whole board is one press away, and it is the whole board that is zoomed
// and swapped here. A story with no tile opens on the whole board already, and
// the step that opened it says so once the tiles have arrived — never read off
// the page, where a crop still on its way would look like no crop at all.
When('I zoom the board in and back out', async ({ shot, scenarioState }) => {
  if (!scenarioState.boardOpensWhole) await shot.clearCrop.click();
  await shot.zoom('zoom in').click();
  await expect(shot.zoomReadout).toHaveText('150%');
  await shot.zoom('zoom out').click();
});

When('I pick the console board', async ({ shot }) => {
  await shot.clearCrop.click();
  await shot.boardPicker.getByRole('button', { name: 'console', exact: true }).click();
});

Then('it is shown beside a design board', async ({ shot }) => {
  await expect(shot.boardPane).toBeVisible();
  await expect(shot.screenshotPane).toBeVisible();
});

// Beneath the modal, not replaced by it: the set's own heading is still in the
// document, under the address of the screenshot.
Then('the set is still open beneath it', async ({ page }) => {
  await expect(page).toHaveURL(/\/shot\//);
  await expect(page.locator('h1', { hasText: CAPTURED_SET })).toBeAttached();
});

Then('the screenshot and the board fill the page', async ({ shot }) => {
  await expect(shot.modal).toHaveCount(0);
  await expect(shot.expanded).toBeVisible();
  await expect(shot.boardPane).toBeVisible();
  await expect(shot.screenshotPane).toBeVisible();
});

Then('there is a way back to the set', async ({ shot }) => {
  await expect(shot.backTo(CAPTURED_SET)).toHaveAttribute('href', `/set/${CAPTURED_SET}`);
});

Then(
  "the badge's padding-left reads {string} as {string}",
  async ({ shot }, value: string, token: string) => {
    const cells = shot.reading('padding-left').getByRole('cell');
    await expect(cells.nth(2)).toHaveText(endsWithWord(value));
    await expect(cells.nth(3)).toContainText(token);
  },
);

Then(
  'its padding-top reads {string} as exempt, {string}',
  async ({ shot }, value: string, reason: string) => {
    const cells = shot.reading('padding-top').getByRole('cell');
    await expect(cells.nth(2)).toHaveText(endsWithWord(value));
    await expect(cells.nth(3)).toContainText('exempt');
    await expect(cells.nth(3)).toContainText(reason);
  },
);

Then('the readings say this screenshot has no token ledger', async ({ shot }) => {
  await expect(
    shot.readingsText(
      'No token ledger for this screenshot. Capture a set from the console to read its spacing.',
    ),
  ).toBeVisible();
});

Then('the board is at 100% and cannot be zoomed out further', async ({ shot }) => {
  await expect(shot.zoomReadout).toHaveText('100%');
  await expect(shot.zoom('zoom out')).toBeDisabled();
});

Then('the board opens whole, not cropped to a tile', async ({ shot }) => {
  // The board, loaded: a crop is cut from the board's own image, so once that
  // has arrived alongside the tiles, any crop coming has been cut.
  await expect(shot.board('atoms 1')).toBeVisible();
  await expect(shot.board('atoms 1')).toHaveJSProperty('complete', true);

  await expect(shot.cropped).toHaveCount(0);
  await expect(shot.clearCrop).toHaveCount(0);
});

Then('the console board is shown', async ({ shot }) => {
  await expect(shot.board('console')).toBeVisible();
});
