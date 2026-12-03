import type { Locator, Page } from '@playwright/test';

/** The two axes the filter bar narrows by. */
type FilterAxis = 'theme' | 'viewport';

/**
 * The set viewer at `/set/<label>`: one screenshot set, a section per tier, a
 * story per article, and a figure per screenshot under them — with the filter
 * bar pinned above.
 *
 * Every locator is a role or a name the app already renders: a tier is a
 * `<section>` labelled by its heading, so a `region`; a story is an `<article>`
 * labelled by its title; a screenshot is a `<figure>`. Role lookups skip what
 * the filter hid, which is what lets "only dark screenshots are shown" be read
 * off `screenshots` directly.
 */
export class SetViewer {
  readonly heading: Locator;
  /** Every screenshot the viewer is SHOWING — a role lookup leaves out the ones
   *  the filter hid. */
  readonly screenshots: Locator;
  /** Every screenshot the page holds, shown or not: the "of" in the count. */
  readonly allScreenshots: Locator;
  /** The bar's count, as it reads under the filter in force. All nine answers
   *  are rendered and CSS reveals one, so only the visible one is the count. */
  readonly count: Locator;

  constructor(private readonly page: Page) {
    // The set's own `h1`, inside its header region: the console's brand line
    // is an `h1` on every page too (ConsoleChrome), so a page-wide lookup
    // finds two.
    this.heading = page
      .getByRole('region', { name: 'set', exact: true })
      .getByRole('heading', { level: 1 });
    this.screenshots = page.getByRole('main').getByRole('figure');
    this.allScreenshots = page.getByRole('main').locator('figure');
    this.count = page
      .getByText(/^showing \d+ of \d+ screenshots · \d+ stories$/)
      .filter({ visible: true });
  }

  /** One tier's section, by the tier its heading leads with. The heading goes on
   *  to say how many stories it holds, so the name is matched at its start. */
  tier(name: string): Locator {
    return this.page
      .getByRole('region', { name: new RegExp(`^${name}\\b`) })
      .filter({ has: this.page.getByRole('heading', { level: 2 }) });
  }

  /** One story's article within a tier, by the title the viewer gives it. */
  story(tier: Locator, title: string): Locator {
    return tier.getByRole('article', { name: title, exact: true });
  }

  /** The screenshots inside a tier or a story. */
  screenshotsIn(scope: Locator): Locator {
    return scope.getByRole('figure');
  }

  /** A screenshot's caption: `<viewport>/<theme>`, then its pixel size. */
  caption(screenshot: Locator): Locator {
    return screenshot.locator('figcaption');
  }

  /**
   * Narrow the viewer to one segment of one axis.
   *
   * The label, not the radio: the radio is a visually hidden native input that
   * takes no pointer events, and its label is what a reader presses.
   */
  async filter(axis: FilterAxis, segment: string) {
    await this.strip(axis).getByText(segment, { exact: true }).click();
  }

  /** The radio a segment is, for asserting what the bar says is checked. */
  segment(axis: FilterAxis, segment: string): Locator {
    return this.strip(axis).getByRole('radio', { name: segment, exact: true });
  }

  /** Every button on the page, by what it offers to do. */
  buttons(name: RegExp): Locator {
    return this.page.getByRole('button', { name });
  }

  private strip(axis: FilterAxis): Locator {
    return this.page.getByRole('group', { name: axis, exact: true });
  }
}
