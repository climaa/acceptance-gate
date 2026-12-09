import * as fs from 'node:fs';
import * as path from 'node:path';

import type { Locator, Page } from '@playwright/test';

/**
 * The manual's server, one constant like census's: the config boots it on this
 * port and the page object visits it, so the two cannot drift. The next port
 * after census's (`census.ts`).
 *
 * `E2E_BASE_URL` never applies: that override aims the blog suite at a
 * deployment, and this server is the build `turbo run e2e` just made.
 */
export const MANUAL_HOST = 'http://localhost:3203';

/**
 * Where the tour's links go: the deployed console, which runs on committed
 * sample data. Spelled out rather than imported from `apps/manual/lib/site.ts`,
 * for the reason `about.ts` gives for its portfolio link: a suite that builds
 * the expected value with the page's own constant agrees with whatever that
 * constant becomes. The links are read, never followed — following them would
 * aim this suite at production and count as a visit there.
 */
export const CONSOLE_ORIGIN = 'https://visual-diff-ui.carloslima.dev';

/** The label each step puts above the scenario it renders. */
const SCENARIO_LABEL = /Checked at merge by “(.+?)”/;

/** The acceptance features, the suite's own: what a tour step's scenario must
 *  name. Read from disk rather than through the manual, whose build already
 *  resolves the same names — the claim here is about what a reader sees. */
const FEATURES_DIR = path.join(import.meta.dirname, '..', 'features', 'acceptance');

/** Every `Scenario:` (and `Scenario Outline:`) name in the acceptance suite. */
export function acceptanceScenarioNames(): Set<string> {
  const names = new Set<string>();
  for (const file of fs.readdirSync(FEATURES_DIR)) {
    if (!file.endsWith('.feature')) continue;
    const source = fs.readFileSync(path.join(FEATURES_DIR, file), 'utf8');
    for (const match of source.matchAll(/^\s*Scenario(?: Outline)?:\s*(.+?)\s*$/gm)) {
      if (match[1]) names.add(match[1]);
    }
  }
  return names;
}

/** The scenario name a step's label quotes, or undefined when it has none. */
export function quotedScenario(text: string): string | undefined {
  return SCENARIO_LABEL.exec(text)?.[1];
}

/** `/start`, the manual's on-boarding tour, located by role and by text. */
export class ManualTourPage {
  readonly mainHeading: Locator;
  /**
   * The tour's steps. A step is the list item that carries the scenario label:
   * the scenario's own steps are list items too, nested inside it, but none of
   * them carries the label, so this matches the outer items only.
   */
  readonly steps: Locator;

  constructor(private readonly page: Page) {
    this.mainHeading = page.getByRole('heading', { level: 1 });
    this.steps = page.getByRole('listitem').filter({ hasText: 'Checked at merge by' });
  }

  async open() {
    await this.page.goto(`${MANUAL_HOST}/start`);
  }

  /** One step's link into the console: the only link a step carries. */
  consoleLink(step: Locator): Locator {
    return step.getByRole('link');
  }

  /** The lines of the scenario a step renders beneath its label. */
  scenarioLines(step: Locator): Locator {
    return step.getByRole('listitem');
  }
}
