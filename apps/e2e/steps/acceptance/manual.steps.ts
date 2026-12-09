import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

import {
  acceptanceScenarioNames,
  CONSOLE_ORIGIN,
  quotedScenario,
} from '../../pages/manual';
import { test } from './fixtures';

const { When, Then } = createBdd(test);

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
