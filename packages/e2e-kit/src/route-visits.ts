import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/**
 * Which pages a scenario opens, written down as it runs, so that census can name the
 * routes no scenario visits.
 *
 * Read at run time and not from the steps: most `goto` calls take a computed address,
 * and a click or `router.push` states none. What the browser's main frame lands on is
 * the one record of all three.
 *
 * Not a visit: a frame inside the page, an address that answered 4xx or 5xx (the page
 * drawn is the miss, not the route), and an address asked for with `request`, which
 * opens no page. Only a scenario that passed is written: a failed one stopped short,
 * and what it reached says nothing of what the suite checks.
 */

/** Under the lane's own `outputDir`, which Playwright empties as a run starts. */
export const VISITS_FOLDER = 'route-visits';

/** One scenario's visits, in one project. census reads this shape (`lib/collect/route-visits.ts`). */
export interface ScenarioVisits {
  /** Its feature file's name, without `.feature`. */
  feature: string;
  /** Every address the main frame landed on, in order. */
  visits: string[];
}

/** The slices of Playwright's objects the recorder touches, so a test double states
 *  exactly what it must provide. */
type VisitedFrame = { url(): string; parentFrame(): unknown };
type VisitedResponse = {
  url(): string;
  status(): number;
  request(): { isNavigationRequest(): boolean };
};
export interface VisitedPage {
  on(event: 'framenavigated', listener: (frame: VisitedFrame) => void): unknown;
  on(event: 'response', listener: (response: VisitedResponse) => void): unknown;
}
export interface VisitedContext {
  on(event: 'page', listener: (page: VisitedPage) => void): unknown;
  pages(): VisitedPage[];
}

/** An address without its fragment: the document's response never carries one. */
const documentOf = (url: string) => url.split('#')[0] ?? url;

/** Follows every page of one browser context. Returns what they have visited so far. */
export function recordVisits(context: VisitedContext): () => string[] {
  const visits: string[] = [];

  const follow = (page: VisitedPage) => {
    const refused = new Set<string>();
    page.on('response', (response) => {
      if (!response.request().isNavigationRequest()) return;
      if (response.status() >= 400) refused.add(documentOf(response.url()));
      else refused.delete(documentOf(response.url()));
    });
    page.on('framenavigated', (frame) => {
      const url = frame.url();
      if (frame.parentFrame() !== null || !/^https?:/.test(url)) return;
      if (!refused.has(documentOf(url))) visits.push(url);
    });
  };
  context.pages().forEach(follow);
  context.on('page', follow);

  return () => [...visits];
}

/** The slice of Playwright's `TestInfo` that says which scenario ran and how it ended. */
export interface ScenarioRun {
  /** The generated spec: `….feature.spec.js`. */
  file: string;
  testId: string;
  status?: string | undefined;
  expectedStatus: string;
  project: { outputDir: string };
}

const SPEC = /\.feature\.spec\.[jt]s$/;

/** Writes a passed scenario's visits under its lane's output. Nothing for any other. */
export function writeVisits(run: ScenarioRun, visits: string[]): void {
  if (!SPEC.test(run.file) || visits.length === 0) return;
  if (run.status !== 'passed' || run.expectedStatus !== 'passed') return;
  const folder = join(run.project.outputDir, VISITS_FOLDER);
  const written: ScenarioVisits = {
    feature: basename(run.file).replace(SPEC, ''),
    visits,
  };
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${run.testId}.json`), `${JSON.stringify(written)}\n`);
}
