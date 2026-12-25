import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

import { test } from './fixtures';

const { When, Then } = createBdd(test);

When('I open a story in the dark theme from its address', async ({ storybook }) => {
  await storybook.openStory('dark');
});

When('I open the same story without a theme in its address', async ({ storybook }) => {
  await storybook.openStory();
});

Then('the story is drawn in the dark theme', async ({ storybook }) => {
  // The story first, so the theme is read off a preview that has rendered rather
  // than one still loading, where no theme has been written yet.
  await expect(storybook.story).toBeVisible();
  await expect(storybook.previewRoot).toHaveAttribute('data-theme', 'dark');
});

Then('the story is drawn in the light theme', async ({ storybook }) => {
  await expect(storybook.story).toBeVisible();
  // Light is the absence of the attribute: tokens.css has no light block, so the
  // preview writes none (packages/storybook-kit/src/color-scheme.ts).
  await expect(storybook.previewRoot).not.toHaveAttribute('data-theme');
});
