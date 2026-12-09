import type { FrameLocator, Locator, Page } from '@playwright/test';

/**
 * The built Storybook's server, one constant like census's and the manual's: the
 * config boots `scripts/serve-storybook.mjs` on this port and the page object
 * visits it, so the two cannot drift. The next port after the manual's.
 *
 * `127.0.0.1`, never `localhost`: the differ's static server listens on the
 * loopback IPv4 address only, and `localhost` can resolve to `::1` first.
 */
export const STORYBOOK_HOST = 'http://127.0.0.1:3204';

/**
 * The story the scenario opens. Any story would do; this one is small, has a
 * baseline in both themes, and is the one the console's own samples use.
 */
export const STORY_ID = 'atoms-badge--accent';

/**
 * The global a story's address sets its theme with, spelled out rather than
 * imported from `@gate/visual-diff/policy`, for the reason `about.ts` gives: a
 * suite that builds the expected address with the code's own constant agrees with
 * whatever that constant becomes, and a link somebody already shared does not.
 */
const THEME_GLOBAL = 'colorScheme';

/** A story in Storybook's own page, as a reader opens and shares it. */
export class StorybookPage {
  /** The preview frame every story is drawn in. */
  readonly preview: FrameLocator;
  /** The preview's root element, where the theme is written. */
  readonly previewRoot: Locator;
  /** What the story drew. */
  readonly story: Locator;

  constructor(private readonly page: Page) {
    this.preview = page.frameLocator('#storybook-preview-iframe');
    this.previewRoot = this.preview.locator('html');
    this.story = this.preview.locator('#storybook-root > *').first();
  }

  /** The story's page, with the theme in the address, or none at all. */
  async openStory(theme?: 'dark' | 'light') {
    // Appended as text, as a shared link carries it: URLSearchParams would encode
    // the colon in `colorScheme:dark`.
    const globals = theme ? `&globals=${THEME_GLOBAL}:${theme}` : '';
    await this.page.goto(`${STORYBOOK_HOST}/?path=/story/${STORY_ID}${globals}`);
  }
}
