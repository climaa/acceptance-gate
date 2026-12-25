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
   * the scenario's own steps and the still's callouts are list items too,
   * nested inside it, but none of them carries the label, so this matches the
   * outer items only.
   */
  readonly steps: Locator;
  /** The read page's one way into playback. */
  readonly playButton: Locator;
  /** The player, present only while the tour plays over the page. */
  readonly player: Locator;

  constructor(private readonly page: Page) {
    this.mainHeading = page.getByRole('heading', { level: 1 });
    this.steps = page.getByRole('listitem').filter({ hasText: 'Checked at merge by' });
    this.playButton = page.getByRole('button', { name: 'Play the tour', exact: true });
    this.player = page.getByRole('region', { name: 'Tour playback' });
  }

  async open(search = '') {
    await this.page.goto(`${MANUAL_HOST}/start${search}`);
  }

  async openCover() {
    await this.page.goto(`${MANUAL_HOST}/`);
  }

  /** One step's link into the console: the only link a step carries. */
  consoleLink(step: Locator): Locator {
    return step.getByRole('link');
  }

  /**
   * The lines of the scenario a step renders beneath its label: the items of
   * the list that follows it, never the still's callout list, which sits above.
   */
  scenarioLines(step: Locator): Locator {
    return step
      .getByRole('list')
      .filter({ hasNot: this.page.locator('.ds-callout-list__item') })
      .getByRole('listitem');
  }

  /**
   * The still a reader sees in `scope`: a step or the player draws one figure
   * for a wide screen and, on a phone, a second one cut round the callouts, and
   * the stylesheet shows one of them.
   */
  visibleStill(scope: Locator): Locator {
    return scope.locator('figure').filter({ visible: true }).first();
  }

  /** The image the theme picked: both are in the figure, one is displayed. */
  stillImage(figure: Locator): Locator {
    return figure.getByRole('img').filter({ visible: true });
  }

  /** The numbered circles on a still, in order. */
  markers(figure: Locator): Locator {
    return figure.locator('.ds-callout-marker');
  }

  /** The callouts listed under a step's still, each a number and a label. */
  calloutItems(step: Locator): Locator {
    return step.locator('.ds-callout-list__item');
  }

  /** A player control by its name: "Play", "Pause", "Next step"… */
  control(name: string): Locator {
    return this.player.getByRole('button', { name, exact: true });
  }

  /** "Step 3 of 5", as the player prints where it is. */
  position(): Locator {
    return this.player.getByText(/^Step \d+ of \d+$/);
  }

  /** The tour's whole running time, in seconds, read off "0:41 / 1:32". */
  async totalSeconds(): Promise<number> {
    const text =
      (await this.player.getByText(/^\d+:\d\d \/ \d+:\d\d$/).textContent()) ?? '';
    const [minutes, seconds] = (text.split('/')[1] ?? '').trim().split(':').map(Number);

    return (minutes ?? 0) * 60 + (seconds ?? 0);
  }

  /** Whether `target` holds focus now. */
  async focused(target: Locator): Promise<boolean> {
    return target.evaluate((element) => element === document.activeElement);
  }
}
