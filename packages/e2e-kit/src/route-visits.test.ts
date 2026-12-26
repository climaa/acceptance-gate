import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  recordVisits,
  type ScenarioRun,
  type VisitedContext,
  type VisitedPage,
  VISITS_FOLDER,
  writeVisits,
} from './route-visits';

type Listener = (value: never) => void;

/** A page whose events a test fires itself. */
function fakePage() {
  const listeners = new Map<string, Listener[]>();
  const fire = (event: string, value: unknown) =>
    (listeners.get(event) ?? []).forEach((listener) => listener(value as never));
  const page = {
    on: (event: string, listener: Listener) =>
      listeners.set(event, [...(listeners.get(event) ?? []), listener]),
  } as unknown as VisitedPage;
  return {
    page,
    lands: (url: string, parent: unknown = null) =>
      fire('framenavigated', { url: () => url, parentFrame: () => parent }),
    answers: (url: string, status: number, navigation = true) =>
      fire('response', {
        url: () => url,
        status: () => status,
        request: () => ({ isNavigationRequest: () => navigation }),
      }),
  };
}

/** A context that already has `open` pages and opens more when a test says so. */
function fakeContext(open: VisitedPage[] = []) {
  const opened: ((page: VisitedPage) => void)[] = [];
  const context: VisitedContext = {
    on: (_event, listener) => opened.push(listener),
    pages: () => open,
  };
  return { context, opens: (page: VisitedPage) => opened.forEach((tell) => tell(page)) };
}

const HOME = 'http://localhost:3100/';
const POST = 'http://localhost:3100/blog/a-post';

describe('recordVisits', () => {
  it('keeps every address the main frame lands on, by a load, a click or a push', () => {
    // Arrange
    const { page, lands, answers } = fakePage();
    const { context, opens } = fakeContext();
    const visits = recordVisits(context);

    // Act
    opens(page);
    lands('about:blank');
    answers(HOME, 200);
    lands(HOME);
    lands(POST); // a push: no document is asked for

    // Assert
    expect(visits()).toEqual([HOME, POST]);
  });

  it('follows a page that was open before it, and a second one', () => {
    // Arrange
    const first = fakePage();
    const second = fakePage();
    const { context, opens } = fakeContext([first.page]);
    const visits = recordVisits(context);

    // Act
    opens(second.page);
    first.lands(HOME);
    second.lands(POST);

    // Assert
    expect(visits()).toEqual([HOME, POST]);
  });

  it('leaves out a frame inside the page', () => {
    // Arrange
    const { page, lands } = fakePage();
    const visits = recordVisits(fakeContext([page]).context);

    // Act
    lands('https://giscus.app/en/widget', {});

    // Assert
    expect(visits()).toEqual([]);
  });

  it('leaves out an address that answered with a miss, whatever its fragment', () => {
    // Arrange
    const { page, lands, answers } = fakePage();
    const visits = recordVisits(fakeContext([page]).context);

    // Act
    answers(POST, 404);
    lands(`${POST}#comments`);

    // Assert
    expect(visits()).toEqual([]);
  });

  it('keeps an address that answers after a miss, and one whose data failed', () => {
    // Arrange
    const { page, lands, answers } = fakePage();
    const visits = recordVisits(fakeContext([page]).context);

    // Act
    answers(POST, 404);
    answers(POST, 200);
    lands(POST);
    answers(HOME, 500, false);
    lands(HOME);

    // Assert
    expect(visits()).toEqual([POST, HOME]);
  });
});

describe('writeVisits', () => {
  let outputDir: string;
  beforeEach(() => {
    outputDir = mkdtempSync(join(tmpdir(), 'route-visits-'));
  });
  afterEach(() => rmSync(outputDir, { recursive: true, force: true }));

  const run = (over: Partial<ScenarioRun> = {}): ScenarioRun => ({
    file: '/e2e/.features-gen/features/acceptance/blog.feature.spec.js',
    testId: 'abc-1',
    status: 'passed',
    expectedStatus: 'passed',
    project: { outputDir },
    ...over,
  });

  it('writes a passed scenario under its lane, by its feature', () => {
    // Arrange & Act
    writeVisits(run(), [HOME]);

    // Assert
    const file = join(outputDir, VISITS_FOLDER, 'abc-1.json');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      feature: 'blog',
      visits: [HOME],
    });
  });

  it.each<[string, Partial<ScenarioRun>, string[]]>([
    ['a failed scenario', { status: 'failed' }, [HOME]],
    ['one expected to fail', { status: 'failed', expectedStatus: 'failed' }, [HOME]],
    ['a skipped one', { status: 'skipped', expectedStatus: 'skipped' }, [HOME]],
    ['a spec no feature made', { file: '/e2e/docs/stills.spec.ts' }, [HOME]],
    ['a scenario that opened no page', {}, []],
  ])('writes nothing for %s', (_name, over, visits) => {
    // Arrange & Act
    writeVisits(run(over), visits);

    // Assert
    expect(readdirSync(outputDir)).toEqual([]);
  });
});
