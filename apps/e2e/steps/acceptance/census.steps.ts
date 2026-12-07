import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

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
