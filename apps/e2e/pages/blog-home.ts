import type { Locator, Page } from '@playwright/test';

/** The blog's home at `/`: who writes it, and the latest articles as cards. */
export class BlogHomePage {
  /** Each card's title. An h3, under the "Latest posts" h2 the index does not have. */
  readonly articleTitles: Locator;
  /** Selected by tag: `<time>` has no role to ask for (`blog-index.ts`). */
  readonly articleDates: Locator;

  constructor(private readonly page: Page) {
    this.articleTitles = page.getByRole('heading', { level: 3 });
    this.articleDates = page.locator('time');
  }

  async open() {
    await this.page.goto('/');
  }

  /** Each card's ISO date. The text beside it says the month alone, too coarse to order by. */
  async dates(): Promise<string[]> {
    return this.articleDates.evaluateAll((times) =>
      times.map((time) => time.getAttribute('datetime') ?? ''),
    );
  }

  async openNewestArticle() {
    await this.articleTitles.first().getByRole('link').click();
  }
}
