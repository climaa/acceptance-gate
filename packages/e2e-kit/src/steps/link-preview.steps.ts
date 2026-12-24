import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

import { test } from '../fixtures';
import { content, duplicates, PREVIEW_TAGS, pngSize } from '../link-preview';

const { When, Then } = createBdd(test);

// Duplicated from the apps' own card on purpose: an expectation that imports the
// value under test cannot catch that value being wrong. 1.91:1 is what Facebook, X,
// LinkedIn and Slack all crop to.
const CARD = { width: 1200, height: 630 };

When('a crawler reads {}', async ({ linkPreviews }, page: string) => {
  if (page === 'every page in the sitemap') await linkPreviews.readAll();
  else await linkPreviews.readPage(page);
});

When(
  '{} requests every page in the sitemap',
  async ({ linkPreviews }, crawler: string) => {
    await linkPreviews.readAll(crawler);
  },
);

Then('the preview has a title and a description', ({ linkPreviews }) => {
  const preview = linkPreviews.onlyPage();

  expect(content(preview, 'og:title')).toBeTruthy();
  expect(content(preview, 'og:description')).toBeTruthy();
});

Then(
  "the preview's address is the page's canonical address",
  async ({ linkPreviews }) => {
    const preview = linkPreviews.onlyPage();
    const { origin } = await linkPreviews.sitemap(preview.host);

    const address = new URL(content(preview, 'og:url') ?? '', 'invalid:/');

    expect(address.origin).toBe(origin);
    expect(address.pathname).toBe(preview.path);
    expect(preview.canonical).toBe(content(preview, 'og:url'));
  },
);

Then("the preview's image has an absolute address", async ({ linkPreviews }) => {
  const preview = linkPreviews.onlyPage();
  const { origin } = await linkPreviews.sitemap(preview.host);

  const image = new URL(content(preview, 'og:image') ?? '', 'invalid:/');

  expect(image.origin).toBe(origin);
});

Then('no two pages share a preview title, description or address', ({ linkPreviews }) => {
  const previews = linkPreviews.pagesRead();

  for (const name of ['og:title', 'og:description', 'og:url']) {
    expect(duplicates(previews.map((preview) => content(preview, name))), name).toEqual(
      [],
    );
  }
});

Then('every page answers 200 without a redirect', ({ linkPreviews }) => {
  const answers = linkPreviews
    .pagesRead()
    .map(({ host, path, status }) => ({ page: `${host}${path}`, status }));

  expect(answers.filter(({ status }) => status !== 200)).toEqual([]);
});

Then(
  'every page carries its preview tags inside the server-rendered head',
  ({ linkPreviews }) => {
    const misplaced = linkPreviews
      .pagesRead()
      .flatMap((preview) =>
        PREVIEW_TAGS.filter((name) => !preview.tags.get(name)?.inHead).map(
          (name) => `${preview.host}${preview.path} ${name}`,
        ),
      );

    expect(misplaced).toEqual([]);
  },
);

Then('every preview image answers 200 as a 1200x630 PNG', async ({ linkPreviews }) => {
  // By host too: two apps may publish the same path, each its own image.
  const images = new Map(
    linkPreviews.pagesRead().map((preview) => {
      const address = content(preview, 'og:image') ?? '';
      return [`${preview.host} ${address}`, { host: preview.host, address }];
    }),
  );

  for (const { host, address } of images.values()) {
    const image = await linkPreviews.image(address, host);

    expect(image.status, address).toBe(200);
    expect(image.contentType, address).toBe('image/png');
    expect(pngSize(image.bytes), address).toEqual(CARD);
  }
});
