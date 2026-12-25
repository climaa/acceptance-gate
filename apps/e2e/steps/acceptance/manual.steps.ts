import { expect } from '@playwright/test';
import { createBdd, type DataTable } from 'playwright-bdd';

import {
  acceptanceScenarioNames,
  CONSOLE_ORIGIN,
  MANUAL_HOST,
  quotedScenario,
  type ManualTourPage,
} from '../../pages/manual';
import { test } from './fixtures';

const { Given, When, Then } = createBdd(test);

/** How many presses of Tab a control may sit away before it counts as unreachable. */
const TAB_LIMIT = 60;

/** An address no route of the manual answers. */
const NO_ROUTE = '/no-page-is-here';

/** Each still the reader sees, one per step, beside the step it belongs to. */
async function visibleStills(manualTour: ManualTourPage) {
  await expect(manualTour.steps.first()).toBeVisible();

  return Promise.all(
    (await manualTour.steps.all()).map(async (step) => ({
      step,
      figure: manualTour.visibleStill(step),
    })),
  );
}

/** Presses `key` until `target` holds focus, at most `limit` times. */
async function tabTo(
  manualTour: ManualTourPage,
  press: (key: string) => Promise<void>,
  target: ReturnType<ManualTourPage['control']>,
  key: string,
  limit: number,
): Promise<boolean> {
  for (let pressed = 0; pressed < limit; pressed += 1) {
    if (await manualTour.focused(target)) return true;
    await press(key);
  }

  return manualTour.focused(target);
}

When("I open the manual's tour", async ({ manualTour }) => {
  await manualTour.open();
  await expect(manualTour.mainHeading).toBeVisible();
});

Then(
  'every step of the tour names the acceptance scenario behind it',
  async ({ manualTour }) => {
    // At least one, not exactly five: how many steps the tour has is the
    // manual's editorial choice, and pinning it here would turn a sixth step
    // into a suite failure rather than a decision.
    await expect(manualTour.steps.first()).toBeVisible();

    const known = acceptanceScenarioNames();
    for (const step of await manualTour.steps.all()) {
      // textContent, not innerText: the label is set in capitals by CSS, and
      // innerText returns what is painted rather than the name in the source.
      const name = quotedScenario((await step.textContent()) ?? '');

      expect(name, 'a tour step without a scenario label').toBeDefined();
      expect(known, `"${name}" is not a scenario of the acceptance suite`).toContain(
        name,
      );
      // The label is not enough on its own: the scenario's lines are what the
      // reader is told stands behind the step.
      await expect(manualTour.scenarioLines(step).first()).toBeVisible();
    }
  },
);

Then('every step of the tour links into the console', async ({ manualTour }) => {
  await expect(manualTour.steps.first()).toBeVisible();

  for (const step of await manualTour.steps.all()) {
    const link = manualTour.consoleLink(step);
    await expect(link).toHaveCount(1);

    const href = await link.getAttribute('href');
    expect(href, 'a tour step link without an address').not.toBeNull();
    // Compared as an origin, not a prefix: a prefix would accept
    // `https://visual-diff-ui.carloslima.dev.example.com`.
    expect(new URL(href ?? '').origin).toBe(CONSOLE_ORIGIN);
  }
});

When("I open the manual's cover", async ({ manualTour }) => {
  await manualTour.openCover();
});

When('I follow {string} on its tour card', async ({ page }, name: string) => {
  await page.getByRole('link', { name, exact: true }).click();
});

Then("I am on the manual's tour", async ({ page, manualTour }) => {
  await expect(page).toHaveURL(`${MANUAL_HOST}/start`);
  await expect(manualTour.mainHeading).toBeVisible();
});

Then('every step of the tour is there to read', async ({ manualTour }) => {
  await expect(manualTour.steps.first()).toBeVisible();
  await expect(manualTour.playButton).toBeVisible();
});

Then('no player is shown', async ({ page, manualTour }) => {
  // The opening is read after the first paint: wait for the page that answers
  // it, then let the clock past it, before saying nothing opened.
  await expect(manualTour.playButton).toBeVisible();
  await page.clock.runFor(500);
  await expect(manualTour.player).toHaveCount(0);
});

Then('every step of the tour shows its still', async ({ manualTour }) => {
  for (const { figure } of await visibleStills(manualTour)) {
    const image = manualTour.stillImage(figure);

    await expect(image).toHaveCount(1);
    await expect(image).toHaveAttribute('alt', /\S/);
    // Loaded, not merely written: an image that 404s keeps its alt and no pixels.
    expect(
      await image.evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBeGreaterThan(0);
  }
});

Then('every still carries numbered callouts', async ({ manualTour }) => {
  for (const { figure } of await visibleStills(manualTour)) {
    const numbers = await manualTour.markers(figure).allTextContents();

    expect(numbers.length, 'a still with no callout').toBeGreaterThan(0);
    expect(numbers).toEqual(numbers.map((_, index) => String(index + 1)));
  }
});

Then(
  'under every still the same numbers are listed, each with its label',
  async ({ manualTour }) => {
    for (const { step, figure } of await visibleStills(manualTour)) {
      const onStill = await manualTour.markers(figure).count();
      const listed = manualTour.calloutItems(step);

      await expect(listed).toHaveCount(onStill);
      for (const [index, item] of (await listed.all()).entries()) {
        await expect(item).toContainText(String(index + 1));
        // textContent less the number: a label, not the number alone.
        const label = ((await item.textContent()) ?? '').replace(/^\s*\d+/, '').trim();
        expect(label, `callout ${index + 1} has no label`).not.toBe('');
      }
    }
  },
);

Then(
  'every step of the tour shows its {word} still',
  async ({ manualTour }, theme: string) => {
    for (const { figure } of await visibleStills(manualTour)) {
      await expect(manualTour.stillImage(figure)).toHaveAttribute(
        'src',
        new RegExp(`-${theme}\\.webp$`),
      );
    }
  },
);

When("I open the manual's tour at step {int}", async ({ manualTour }, step: number) => {
  await manualTour.open(`?step=${step}`);
});

When('I press {string}', async ({ page }, name: string) => {
  await page.getByRole('button', { name, exact: true }).click();
});

Then('the player shows step {int}', async ({ manualTour }, step: number) => {
  // Not "of 5": how many steps the tour has is the manual's choice, as above.
  await expect(manualTour.position()).toHaveText(new RegExp(`^Step ${step} of \\d+$`));
});

Then('the player is paused', async ({ manualTour }) => {
  await expect(manualTour.control('Play')).toBeVisible();
});

Then('the player is playing', async ({ manualTour }) => {
  await expect(manualTour.control('Pause')).toBeVisible();
});

Then('the address carries step {int}', async ({ page }, step: number) => {
  await expect(page).toHaveURL(new RegExp(`[?&]step=${step}(&|#|$)`));
});

When("the tour's full running time passes", async ({ page, manualTour }) => {
  await expect(manualTour.position()).toBeVisible();
  const total = await manualTour.totalSeconds();

  // Past the end and then some: had it been running, it would stand on the
  // last step now.
  await page.clock.fastForward((total + 5) * 1000);
});

When('the first step has played through', async ({ page, manualTour }) => {
  await expect(manualTour.position()).toHaveText(/^Step 1 of/);
  const total = await manualTour.totalSeconds();

  // A second at a time, so it lands in step 2 rather than jumping past it.
  for (let second = 0; second <= total; second += 1) {
    if (!/^Step 1 of/.test((await manualTour.position().textContent()) ?? '')) return;
    await page.clock.fastForward(1000);
  }
});

When(
  'I reach {string} with the keyboard and press Enter',
  async ({ page, manualTour }, name: string) => {
    const target = page.getByRole('button', { name, exact: true });
    await expect(target).toBeVisible();
    const press = (key: string) => page.keyboard.press(key);

    // Forward first, then back: a control behind focus is reached with
    // Shift+Tab, never with a click or a `focus()` call.
    const reached =
      (await tabTo(manualTour, press, target, 'Tab', TAB_LIMIT)) ||
      (await tabTo(manualTour, press, target, 'Shift+Tab', TAB_LIMIT * 2));

    expect(reached, `"${name}" is not reachable with the keyboard`).toBe(true);
    await page.keyboard.press('Enter');
  },
);

Given('I have asked for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

Then(
  'the player shows step {int} with every callout of its still at once',
  async ({ manualTour }, step: number) => {
    await expect(manualTour.position()).toHaveText(new RegExp(`^Step ${step} of`));
    const markers = manualTour.markers(manualTour.visibleStill(manualTour.player));

    expect(await markers.count(), 'a still with no callout').toBeGreaterThan(0);
    for (const marker of await markers.all()) await expect(marker).toBeAttached();
  },
);

Then(
  'the player shows step {int} on its first callout',
  async ({ manualTour }, step: number) => {
    await expect(manualTour.position()).toHaveText(new RegExp(`^Step ${step} of`));
    const current = manualTour
      .visibleStill(manualTour.player)
      .locator('[aria-current="step"]');

    await expect(current).toHaveText('1');
  },
);

When(
  'I request each of these manual addresses:',
  async ({ page, scenarioState }, table: DataTable) => {
    scenarioState.statuses = [];
    for (const { address } of table.hashes()) {
      const response = await page.goto(`${MANUAL_HOST}${address}`);
      scenarioState.statuses.push({ address: address ?? '', status: response?.status() });
    }
  },
);

Then('each of them answers 200', ({ scenarioState }) => {
  const { statuses } = scenarioState;
  if (statuses === undefined) {
    throw new Error(
      'No addresses requested — "I request each of these…" must run first.',
    );
  }

  expect(statuses.length).toBeGreaterThan(0);
  for (const { address, status } of statuses) expect(status, address).toBe(200);
});

When('I request a manual address under no route', async ({ page, scenarioState }) => {
  scenarioState.response = await page.goto(`${MANUAL_HOST}${NO_ROUTE}`);
});
