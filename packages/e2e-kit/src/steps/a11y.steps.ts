import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

import { test } from '../fixtures';

const { When, Then } = createBdd(test);

When('I switch to the dark theme', async ({ chrome }) => {
  await chrome.switchToDarkTheme();
});

Then('the page has no accessibility violations', async ({ chrome }) => {
  // The scan itself lives on `Chrome` so every caller asks axe the same question;
  // the claim that the answer is empty is this step's, and stays here.
  const { violations, summary } = await chrome.axeViolations();
  expect(violations, `accessibility violations: ${summary}`).toEqual([]);
});
