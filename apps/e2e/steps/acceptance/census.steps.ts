import { expect } from '@playwright/test';
import { createBdd, type DataTable } from 'playwright-bdd';

import type { CensusDimension, CensusLayout } from '../../pages/census';
import { VD_HOSTS } from '../../pages/visual-diff-hosts';
import { type ScenarioState, test } from './fixtures';

const { When, Then } = createBdd(test);

const DIMENSIONS = ['Code', 'Visual', 'Acceptance', 'Health'] as const;

/** A sentence's dimension, refused by name when it is none of the four. */
function dimensionNamed(name: string): CensusDimension {
  const found = DIMENSIONS.find((dimension) => dimension === name);
  if (found === undefined) throw new Error(`"${name}" is no dimension of the census.`);
  return found;
}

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

When('I open the dimension {string}', async ({ census, scenarioState }, name: string) => {
  const dimension = dimensionNamed(name);
  await expect(census.mainHeading).toBeVisible();
  scenarioState.gapCount = await census.gapsCounted(dimension);
  await census.openDimension(dimension);
});

Then(
  'the coverage shows a value for {string} alone',
  async ({ census }, name: string) => {
    await expect(census.coverageMeter(dimensionNamed(name))).toHaveAttribute(
      'aria-valuenow',
      /^\d+(\.\d+)?$/,
    );
    await expect(census.coverageMeters()).toHaveCount(1);
  },
);

// The heading counts every gap, folded or not, and holds at none: a dimension whose
// last gap is closed is no fault of the page.
Then(
  'the gaps listed are as many as the home counted for {string}',
  async ({ census, scenarioState }, name: string) => {
    expect(scenarioState.gapCount, `the home counted ${name}'s gaps`).toBeDefined();
    await expect(census.gapsHeading()).toHaveText(`Gaps ${scenarioState.gapCount}`);
  },
);

When('I open its category from the breadcrumb', async ({ census }) => {
  await census.openCategoryFromBreadcrumb();
});

When('I open the {string} card', async ({ census }, title: string) => {
  await census.openCard(title);
});

When('I open the first kind that has findings', async ({ census, scenarioState }) => {
  scenarioState.findingKind = await census.openFirstKind();
});

Then("the kind is the page's main heading", async ({ census, scenarioState }) => {
  expect(scenarioState.findingKind?.name, 'the step before read a kind').toBeTruthy();
  await expect(census.mainHeading).toHaveText(scenarioState.findingKind!.name);
});

// The row's count and the groups come from two parts of the measurement
// (`health.dead` and `health.deadCode`), so they can disagree.
Then(
  'its priorities add up to the findings the kind counted',
  async ({ census, scenarioState }) => {
    await expect(census.priorityGroups().first()).toBeVisible();
    const counts = await census.priorityCounts();
    const total = counts.reduce((sum, count) => sum + count, 0);
    expect(total).toBe(scenarioState.findingKind?.count);
  },
);

Then(
  'each priority with findings offers one prompt for all of them',
  async ({ census }) => {
    const groups = census.priorityGroups();
    await expect(groups.first()).toBeVisible();
    for (const [index, count] of (await census.priorityCounts()).entries()) {
      const prompt = new RegExp(`^Copy /sc:\\S+ prompt for all ${count} `);
      await expect(groups.nth(index).getByRole('button', { name: prompt })).toHaveCount(
        1,
      );
    }
  },
);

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

/** The narrowest a first column may be: some ten characters of a name. */
const NAME_ROOM = 64;

// The gate photographs census at 390 and 1280px, so nothing else sees these widths.
When(
  'I open these census pages in windows {int}, {int} and {int} pixels wide:',
  async (
    { census, scenarioState },
    narrow: number,
    middle: number,
    wide: number,
    pages: DataTable,
  ) => {
    scenarioState.layouts = [];
    for (const { page } of pages.hashes()) {
      await census.openHome();
      if (page !== 'Overview') {
        await census.workspace(page!).click();
        await expect(census.mainHeading).toContainText(page!);
      }
      scenarioState.layouts.push(
        ...(await census.layoutsAt(page!, [narrow, middle, wide])),
      );
    }
  },
);

/** The layouts the step before read, each of which must have been read. */
function layoutsOf({ layouts }: ScenarioState): CensusLayout[] {
  if (!layouts?.length) throw new Error('no census page was measured');
  return layouts;
}

Then('none of them is wider than its window', ({ scenarioState }) => {
  for (const { where, overflow } of layoutsOf(scenarioState)) {
    expect(overflow, `${where} runs past its window`).toBeLessThanOrEqual(0);
  }
});

Then('their breadcrumbs stay clear of the search', ({ scenarioState }) => {
  for (const { where, breadcrumbClearance } of layoutsOf(scenarioState)) {
    expect(breadcrumbClearance, `${where}, breadcrumb to search`).toBeGreaterThan(0);
  }
});

Then('their cards stay clear of each other', ({ scenarioState }) => {
  for (const { where, overlaps } of layoutsOf(scenarioState)) {
    expect(overlaps, where).toEqual([]);
  }
});

Then('their tables leave the first column room for a name', ({ scenarioState }) => {
  for (const { where, narrowestName } of layoutsOf(scenarioState)) {
    expect(narrowestName, `${where}, narrowest name`).toBeGreaterThanOrEqual(NAME_ROOM);
  }
});
