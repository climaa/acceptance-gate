import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

/** The WCAG levels every suite scans at. */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** One violation, reduced to what a failure message can print. */
export interface A11yScan {
  violations: { id: string; nodes: number }[];
  /** `rule-id (3), other-rule (1)` — the whole scan on one line. */
  summary: string;
}

/**
 * Whether every finite animation is over, so axe reads the colours a person is left
 * looking at and not a frame on the way to them: a theme change eases the header's
 * colours, and a scan that starts inside that reads a contrast nobody sees. A loop
 * that never ends (Skeleton, Spinner) is left running.
 *
 * Asked of the state and never of `animation.finished`: for a transition on content
 * the browser is not rendering, under a trace, Chromium reports it finished and
 * leaves that promise pending for good.
 *
 * Runs in the page, so it can read nothing of this module.
 */
export const settled = () =>
  document
    .getAnimations()
    .every(
      ({ effect, playState }) =>
        playState !== 'running' || effect?.getComputedTiming().endTime === Infinity,
    );

/**
 * The header every page renders, and the scan of the page under it.
 *
 * `themeToggle` is found by `ThemeToggle`'s default accessible name. A site that
 * translates it passes its own locator; one whose theme is chosen some other way
 * extends this class and replaces `switchToDarkTheme`.
 */
export class Chrome {
  constructor(
    protected readonly page: Page,
    protected readonly themeToggle: Locator = page.getByRole('button', {
      name: 'Dark theme',
    }),
  ) {}

  /** Drives the real toggle, never `page.emulateMedia` or a direct attribute
   *  write — the scenario exists to exercise the shipping switch. Waits for
   *  `data-theme="dark"` to land on `<html>` before returning, so a scan
   *  started right after never races the click's own state update. */
  async switchToDarkTheme() {
    await this.themeToggle.click();
    await this.page.waitForFunction(
      () => document.documentElement.dataset.theme === 'dark',
    );
  }

  /**
   * The axe scan every accessibility scenario asserts on. One implementation
   * because they must agree on what "no violations" means: same rule tags, same
   * settled DOM, and the same readable failure line (rule ids and node counts,
   * never a giant object diff).
   *
   * Returns rather than asserts: the claim belongs to a step.
   */
  async axeViolations(): Promise<A11yScan> {
    // Settle the initial render so axe evaluates a stable DOM.
    await this.page.getByRole('heading').first().waitFor({ state: 'visible' });
    await this.page.waitForFunction(settled);

    const results = await new AxeBuilder({ page: this.page })
      .withTags(AXE_TAGS)
      .analyze();
    const violations = results.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.length,
    }));

    return {
      violations,
      summary: violations.map((v) => `${v.id} (${v.nodes})`).join(', '),
    };
  }
}
