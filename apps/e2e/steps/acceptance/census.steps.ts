import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

import { VD_HOSTS } from '../../pages/visual-diff-hosts';
import { test } from './fixtures';

const { When, Then } = createBdd(test);

const DIMENSIONS = ['Code', 'Visual', 'Acceptance', 'Health'] as const;

When('I visit the census home', async ({ census }) => {
  await census.openHome();
});

Then('the page has a main heading {string}', async ({ census }, name: string) => {
  await expect(census.mainHeading).toHaveText(name);
});

Then('the coverage shows a value for each dimension', async ({ census }) => {
  for (const dimension of DIMENSIONS) {
    await expect(census.coverageMeter(dimension)).toHaveAttribute(
      'aria-valuenow',
      /^\d+(\.\d+)?$/,
    );
  }
});

When('I open a workspace from the home', async ({ census, scenarioState }) => {
  await census.showWorkspaces();
  const link = census.firstWorkspace();
  // The link's text ends in its status, read out after a comma: "@gate/ui, measured".
  scenarioState.workspaceName = (await link.textContent())?.split(',')[0]?.trim();
  await link.click();
});

Then(
  'the workspace page has its name as the main heading',
  async ({ census, scenarioState }) => {
    expect(
      scenarioState.workspaceName,
      'the step before read a workspace name',
    ).toBeTruthy();
    await expect(census.mainHeading).toContainText(scenarioState.workspaceName!);
  },
);

When('I visit the census page of {string}', async ({ census }, workspace: string) => {
  await census.openHome();
  await census.showWorkspaces();
  await census.workspace(workspace).click();
  await expect(census.mainHeading).toContainText(workspace);
});

// Read off the page, never pinned: which variant sits farthest from its tile moves
// with every measurement. The link's name carries the key whole; the cell's text
// breaks it for the line. The row comes from the committed measurement and its shot
// from packages/visual-diff/__baselines__: a story renamed or dropped and accepted
// without measuring again fails here, because census would link a shot that is gone.
// The href is census's own redirect, so the Then below proves the redirect ran.
When(
  'I read the first variant the tile distances list',
  async ({ census, scenarioState }) => {
    const link = census.firstShotLink();
    await expect(link).toHaveAttribute(
      'href',
      /^\/api\/visual-diff\/set\/baselines\/shot\//,
    );
    const name = await link.getAttribute('aria-label');
    expect(name, 'the first tile distance row has a shot link').toMatch(/: shot$/);
    scenarioState.variantKey = name!.replace(/: shot$/, '');
  },
);

When("I open that variant's shot", async ({ census, scenarioState }) => {
  expect(scenarioState.variantKey, 'the step before read a variant').toBeTruthy();
  await census.shotLink(scenarioState.variantKey!).click();
});

Then(
  "the console the census is paired with shows that variant's shot from the baselines",
  async ({ page, shot, scenarioState }) => {
    const key = encodeURIComponent(scenarioState.variantKey!);
    await expect(page).toHaveURL(`${VD_HOSTS.seeded}/set/baselines/shot/${key}`);
    await expect(shot.expanded).toBeVisible();
    await expect(shot.screenshotPane).toBeVisible();
  },
);
