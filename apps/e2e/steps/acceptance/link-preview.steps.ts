import { expect } from '@playwright/test';
import { content, duplicates } from '@gate/e2e-kit/link-preview';
import { createBdd } from 'playwright-bdd';

import { test } from './fixtures';

const { Then } = createBdd(test);

// Every other step of link-preview.feature is the kit's
// (packages/e2e-kit/src/steps/link-preview.steps.ts).

Then('no two articles share a preview image', ({ linkPreviews }) => {
  const articles = linkPreviews
    .pagesRead()
    .filter((preview) => content(preview, 'og:type') === 'article');

  expect(articles.length).toBeGreaterThan(0);
  expect(duplicates(articles.map((preview) => content(preview, 'og:image')))).toEqual([]);
});
