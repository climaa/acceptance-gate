import { expect, type Locator, type Page } from '@playwright/test';

import { escapeRegExp } from './regexp';

/**
 * census's server, one constant like the blog's and the console's: the config
 * boots it on this port and the page object visits it, so the two cannot drift.
 * The next port after the console's two worlds (`visual-diff-hosts.ts`).
 *
 * `E2E_BASE_URL` never applies: that override aims the blog suite at a
 * deployment, and this server is the build `turbo run e2e` just made.
 */
export const CENSUS_HOST = 'http://localhost:3202';

export type CensusDimension = 'Code' | 'Visual' | 'Acceptance' | 'Health';

/** The census home and the pages it links to, located by role. */
export class CensusPage {
  readonly mainHeading: Locator;
  /** The sidebar's Workspaces section: every workspace, grouped by category. */
  readonly workspaces: Locator;

  constructor(private readonly page: Page) {
    this.mainHeading = page.getByRole('heading', { level: 1 });
    this.workspaces = page
      .getByRole('navigation', { name: 'Sidebar' })
      .locator('section', { has: page.getByRole('heading', { name: 'Workspaces' }) });
  }

  async openHome() {
    await this.page.goto(`${CENSUS_HOST}/`);
  }

  /**
   * One bar of the home's coverage, by the dimension its label names. The bar is
   * the Meter atom (`role="meter"`, labelled "<Dimension> coverage"), so the value
   * is read from `aria-valuenow` rather than from the figure printed beside it.
   */
  coverageMeter(dimension: CensusDimension): Locator {
    return this.page.getByRole('meter', { name: `${dimension} coverage`, exact: true });
  }

  /** Every bar of the coverage card, whichever dimensions the page keeps. */
  coverageMeters(): Locator {
    return this.page.getByRole('meter', { name: / coverage$/ });
  }

  /**
   * How many gaps the home counts in a dimension, or undefined on a page with no such
   * figure. Read from the name of the "Gaps per dimension" drawing, which says every
   * count at both widths, where the phone's filter strip drops them.
   */
  async gapsCounted(dimension: CensusDimension): Promise<number | undefined> {
    const figure = this.page.getByRole('img', { name: /^Gaps per dimension: / });
    if ((await figure.count()) === 0) return undefined;
    const name = await figure.getAttribute('aria-label');
    const count = new RegExp(`\\b${dimension} (\\d+)`, 'i').exec(name ?? '')?.[1];
    return count === undefined ? undefined : Number(count);
  }

  /** The heading over a page's list of gaps, which counts them all, folded or not. */
  gapsHeading(): Locator {
    return this.page.getByRole('heading', { level: 2, name: /^Gaps \d+$/ });
  }

  /** Follows a link that routes on the client, until the address has changed. */
  private async follow(link: Locator) {
    const before = this.page.url();
    await link.click();
    await this.page.waitForURL((url) => url.href !== before);
  }

  /** By the band's filter: "Gaps by dimension" on a desktop, "Dimension" on a phone. */
  async openDimension(dimension: CensusDimension) {
    await this.follow(
      this.page
        .getByRole('group', { name: /^(Gaps by dimension|Dimension)$/ })
        .getByRole('link', { name: new RegExp(`^${dimension}\\b`) }),
    );
  }

  /** A workspace's category is the last link of its breadcrumb. */
  async openCategoryFromBreadcrumb() {
    await this.follow(
      this.page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link').last(),
    );
  }

  /** A card whose title opens a page of its own. */
  async openCard(title: string) {
    await this.follow(
      this.page
        .getByRole('heading', { name: title, exact: true })
        .getByRole('link', { name: title, exact: true }),
    );
  }

  /** The first row under "By kind" that opens a page: a kind with no findings has none. */
  private firstKindRow(): Locator {
    return this.page
      .locator('section', { has: this.page.getByRole('heading', { name: 'By kind' }) })
      .getByRole('listitem')
      .filter({ has: this.page.getByRole('link') })
      .first();
  }

  /** Opens that kind, and says what its row called it and how many it counted. */
  async openFirstKind(): Promise<{ name: string; count: number }> {
    const row = this.firstKindRow();
    const link = row.getByRole('link');
    const name = (await link.innerText()).trim();
    // The row ends in its count, after the priorities' own.
    const count = Number(/(\d+)\s*$/.exec(await row.innerText())?.[1]);
    await this.follow(link);
    return { name, count };
  }

  /** A kind's findings, one section per priority that has any. */
  priorityGroups(): Locator {
    return this.page.locator('section', {
      has: this.page.getByRole('heading', { name: / priority: \d+$/ }),
    });
  }

  /** How many findings each of those headings counts. */
  async priorityCounts(): Promise<number[]> {
    const headings = this.priorityGroups().getByRole('heading', { level: 2 });
    const texts = await headings.allInnerTexts();
    return texts.map((text) => Number(/(\d+)\s*$/.exec(text)?.[1]));
  }

  /**
   * Opens the sidebar when it is a closed drawer, on a phone. The toggle does
   * nothing before hydration, so it is pressed again until the list shows.
   */
  async showWorkspaces() {
    await expect(async () => {
      if (!(await this.workspaces.isVisible())) {
        await this.page.getByRole('button', { name: 'Sidebar' }).click();
      }
      await expect(this.workspaces).toBeVisible({ timeout: 1000 });
    }).toPass();
  }

  /** The first workspace the sidebar lists. The home lists no gaps to open one from. */
  firstWorkspace(): Locator {
    return this.workspaces.getByRole('link').first();
  }

  /** A workspace's link in the sidebar, whose name is `<workspace> , <status>`. */
  workspace(name: string): Locator {
    return this.workspaces.getByRole('link', {
      name: new RegExp(`^${escapeRegExp(name)}\\s*,`),
    });
  }

  /** A workspace page's tile distances, one row per variant, farthest first. */
  tileDistanceRows(): Locator {
    return this.page
      .getByRole('table', { name: 'Tile distances' })
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell') });
  }

  /** The first row's shot link: the variant farthest from its tile. */
  firstShotLink(): Locator {
    return this.tileDistanceRows()
      .first()
      .getByRole('link', { name: /: shot$/ });
  }

  /** The link that opens a variant's shot, named `<variant key>: shot`. */
  shotLink(variantKey: string): Locator {
    return this.page.getByRole('link', { name: `${variantKey}: shot`, exact: true });
  }
}
