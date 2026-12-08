import { expect, type Locator, type Page } from '@playwright/test';

/**
 * census's server, one constant like the blog's and the console's: the config
 * boots it on this port and the page object visits it, so the two cannot drift.
 * The next port after the console's two worlds (`visual-diff-hosts.ts`).
 *
 * `E2E_BASE_URL` never applies: that override aims the blog suite at a
 * deployment, and this server is the build `turbo run e2e` just made.
 */
export const CENSUS_HOST = 'http://localhost:3202';

/** The census home and the workspace pages it links to, located by role. */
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
  coverageMeter(dimension: 'Code' | 'Visual' | 'Acceptance' | 'Health'): Locator {
    return this.page.getByRole('meter', { name: `${dimension} coverage`, exact: true });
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
      name: new RegExp(`^${escape(name)}\\s*,`),
    });
  }

  /** A workspace page's tile distances, one row per variant, farthest first. */
  tileDistanceRows(): Locator {
    return this.page
      .getByRole('table', { name: 'Tile distances' })
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell') });
  }

  /** The link that opens a variant's shot, named `<variant key>: shot`. */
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

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
