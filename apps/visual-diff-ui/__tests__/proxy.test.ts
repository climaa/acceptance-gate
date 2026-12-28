import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/dist/server/web/spec-extension/request';
import {
  answerFor,
  comparisonAnswer,
  isMissingReport,
  isMissingSet,
  isMissingShot,
  proxy,
  reportAnswer,
} from '../proxy';
import { within } from '../lib/paths';

/**
 * The proxy: the only place left that can put `404` on a missing report.
 *
 * The page cannot. `notFound()` renders the right page with the wrong status,
 * because under `cacheComponents` the shell has already gone out by the time
 * the page's own read comes back — measured, and unmoved by `instant = false`
 * on the page and the root layout together.
 *
 * Asserted mostly through the decisions, which hold every branch. `proxy()`
 * itself is asserted with Next's own `NextRequest` and `NextResponse`, swapped in
 * for this file over the `next/server` stub, which exports `connection()` alone
 * by design: a fake of either would hide the moment something began depending on
 * the real one. That the rewrite really carries a 404 was measured against a
 * production build, and CI re-measures it.
 */

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  NextResponse: (await import('next/dist/server/web/spec-extension/response'))
    .NextResponse,
}));

const temporaryDirs: string[] = [];

afterEach(() => {
  delete process.env.VISUAL_DIFF_DATA_DIR;
  for (const dir of temporaryDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** A configured data directory holding exactly the reports named. */
function dataDirWith(...reports: string[]): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-proxy-')));
  temporaryDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'reports'), { recursive: true });

  for (const id of reports) {
    const file = within(dir, 'reports', id, 'summary.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{}');
  }

  process.env.VISUAL_DIFF_DATA_DIR = dir;

  return dir;
}

const ask = (pathname: string) => isMissingReport(pathname);

const REPORT = 'main-2026-08-17__main-2026-08-13';

describe('the report proxy', () => {
  it('lets a report that exists through untouched', () => {
    // Arrange
    dataDirWith(REPORT);

    // Act
    const answer = ask(`/report/${REPORT}`);

    // Assert
    // Untouched is what keeps the route's static shell: the page answers this
    // request exactly as it did before this file existed.
    expect(answer).toBe(false);
  });

  it('answers a report that does not exist with a 404', () => {
    // Arrange
    dataDirWith(REPORT);

    // Act
    const answer = ask('/report/never-ran__never-ran');

    // Assert
    expect(answer).toBe(true);
  });

  // The deleted report, which is the arrival this whole file exists for: the id
  // is well-formed and was real, and the tree it names is gone.
  it('answers a report deleted since the link was drawn with a 404', () => {
    // Arrange
    const dir = dataDirWith(REPORT);
    fs.rmSync(path.join(dir, 'reports', REPORT), { recursive: true });

    // Act
    const answer = ask(`/report/${REPORT}`);

    // Assert
    expect(answer).toBe(true);
  });

  // `hasReport` refuses a climb by throwing, and a throw here is a 500 on the
  // one path whose entire job is to produce a 404.
  it('answers an id that climbs out of the data directory without throwing', () => {
    // Arrange
    dataDirWith(REPORT);

    // Act
    const answer = ask('/report/..%2F..%2Fetc%2Fpasswd');

    // Assert
    expect(answer).toBe(true);
  });

  /**
   * The instance with nothing to say.
   *
   * A proxy is bundled as its own function, so "no such report" and "this
   * function shipped without the tree to look in" arrive here as the same
   * `false`. Answering the second with a 404 would take every report on a
   * deployment down at once, so an unreadable tree means the route answers as
   * it always did.
   */
  it('stays out of the way when there is no reports tree to read', () => {
    // Arrange
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-proxy-')));
    temporaryDirs.push(dir);
    fs.writeFileSync(path.join(dir, 'sets.json'), '{"sets":[]}');
    process.env.VISUAL_DIFF_DATA_DIR = dir;

    // Act
    const answer = ask('/report/never-ran__never-ran');

    // Assert
    expect(answer).toBe(false);
  });
});

/** A configured data directory holding exactly the capture sets named. */
function setsDirWith(...labels: string[]): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-proxy-set-')));
  temporaryDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'sets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'sets.json'), '{"sets":[]}');

  for (const label of labels) {
    fs.mkdirSync(within(dir, 'sets', label), { recursive: true });
  }

  process.env.VISUAL_DIFF_DATA_DIR = dir;

  return dir;
}

describe('the set proxy', () => {
  it('lets a set this instance holds through untouched', () => {
    // Arrange
    setsDirWith('main-2026-08-17');

    // Act
    const answer = isMissingSet('/set/main-2026-08-17');

    // Assert
    expect(answer).toBe(false);
  });

  it('answers a set this instance never captured with a 404', () => {
    // Arrange
    setsDirWith('main-2026-08-17');

    // Act
    const answer = isMissingSet('/set/never-captured');

    // Assert
    expect(answer).toBe(true);
  });

  /**
   * The one branch that needs no tree at all. "Not a label" is a fact about the
   * string, so this answers even where the report half would have to stay quiet
   * — and it is what keeps a climbing segment from reaching the route.
   */
  it('refuses a segment that is not a label, with no data directory to read', () => {
    // Arrange
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-proxy-set-')));
    temporaryDirs.push(dir);
    fs.writeFileSync(path.join(dir, 'sets.json'), '{"sets":[]}');
    process.env.VISUAL_DIFF_DATA_DIR = dir;

    // Act
    const answer = isMissingSet('/set/..%2F..%2Fetc');

    // Assert
    expect(answer).toBe(true);
  });

  /**
   * The corpus lives in the checkout, not the data directory, and a proxy is
   * bundled as its own function — so "no corpus" and "shipped without the
   * checkout" are one answer here. It says nothing, and the page tells the two
   * apart with an empty state at 200.
   */
  it('never calls the corpus a miss', () => {
    // Arrange
    setsDirWith();

    // Act
    const answer = isMissingSet('/set/baselines');

    // Assert
    expect(answer).toBe(false);
  });

  it('stays out of the way when there is no sets tree to read', () => {
    // Arrange
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-proxy-set-')));
    temporaryDirs.push(dir);
    // Populated, or `dataDirFrom` calls it "no data here" and resolves to the
    // committed fixtures instead — which have a `sets/` tree, so the assertion
    // below would be about the wrong directory entirely.
    fs.writeFileSync(path.join(dir, 'sets.json'), '{"sets":[]}');
    process.env.VISUAL_DIFF_DATA_DIR = dir;

    // Act
    const answer = isMissingSet('/set/never-captured');

    // Assert
    expect(answer).toBe(false);
  });
});

const SHOT = 'atoms__desktop__light__atoms-badge--accent';

/** A data directory holding one set with one screenshot in it. */
function shotDirWith(label: string, key: string): void {
  const dir = setsDirWith(label);
  fs.writeFileSync(path.join(dir, 'sets', label, `${key}.png`), '');
}

describe('the shot proxy', () => {
  it('lets a screenshot the set holds through untouched', () => {
    // Arrange
    shotDirWith('main-2026-10-16', SHOT);

    // Act
    const answer = isMissingShot(`/set/main-2026-10-16/shot/${SHOT}`);

    // Assert
    expect(answer).toBe(false);
  });

  it('answers a screenshot the set does not hold with a 404', () => {
    // Arrange
    shotDirWith('main-2026-10-16', SHOT);

    // Act
    const answer = isMissingShot(
      '/set/main-2026-10-16/shot/atoms__desktop__dark__atoms-badge--accent',
    );

    // Assert
    expect(answer).toBe(true);
  });

  it('answers a set this instance never captured with a 404', () => {
    // Arrange
    shotDirWith('main-2026-10-16', SHOT);

    // Act
    const answer = isMissingShot(`/set/never-captured/shot/${SHOT}`);

    // Assert
    expect(answer).toBe(true);
  });

  it('refuses a key that names no variant, with no tree read', () => {
    // Arrange
    shotDirWith('main-2026-10-16', SHOT);

    // Act
    const answer = isMissingShot('/set/main-2026-10-16/shot/..%2Fsets.json');

    // Assert
    expect(answer).toBe(true);
  });

  it('never calls a corpus screenshot a miss', () => {
    // Arrange
    setsDirWith();

    // Act
    const answer = isMissingShot(`/set/baselines/shot/${SHOT}`);

    // Assert
    expect(answer).toBe(false);
  });

  it('refuses a segment that will not decode', () => {
    // Arrange
    setsDirWith();

    // Act
    const answer = isMissingShot(`/set/%/shot/${SHOT}`);

    // Assert
    expect(answer).toBe(true);
  });
});

/**
 * A segment that will not decode at all.
 *
 * `decodeURIComponent('%')` throws `URIError`, and both checks decoded before
 * anything caught it — so `/report/%` and `/set/%` answered 500, on the one path
 * that exists to answer 404. Measured against a running server, both routes,
 * before the guard went in.
 */
describe('a segment that is not even a string', () => {
  it.each([
    ['a bare percent', '%'],
    ['a truncated escape', '%E0%A4%A'],
  ])('answers a set with %s as a miss rather than throwing', (_case, segment) => {
    // Arrange
    setsDirWith('main-2026-08-17');

    // Act
    const answer = isMissingSet(`/set/${segment}`);

    // Assert
    expect(answer).toBe(true);
  });

  it('answers a report with a malformed escape as a miss rather than throwing', () => {
    // Arrange
    dataDirWith(REPORT);

    // Act
    const answer = isMissingReport('/report/%');

    // Assert
    expect(answer).toBe(true);
  });
});

/** A variant row with only the fields the lookup reads set to anything telling. */
const variant = (key: string, bucket: string) => {
  const [tier, viewport, theme, id] = key.split('__');

  return {
    key,
    id,
    tier,
    viewport,
    theme,
    bucket,
    overlapDiffPixels: 0,
    marginPixels: 0,
    diffPixels: 0,
    allowedDiffPixels: 0,
    width: null,
    height: null,
    sizeDelta: null,
    violations: [],
    error: null,
  };
};

const CHANGED = 'atoms__desktop__light__atoms-prose--default';
const A11Y = 'atoms__desktop__dark__atoms-badge--default';

/** A configured data directory holding one report with a real summary. */
function reportWithVariants(): void {
  const dir = dataDirWith();
  const file = within(dir, 'reports', REPORT, 'summary.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({
      schemaVersion: 1,
      exitCode: 1,
      thresholds: { maxDiffPixels: 0, maxDiffRatio: 0 },
      env: {},
      // Every bucket, because the schema's record is keyed by the whole enum.
      counts: { unchanged: 0, changed: 1, added: 0, removed: 0, errored: 0, a11y: 1 },
      warnings: [],
      variants: [variant(CHANGED, 'changed'), variant(A11Y, 'a11y')],
    }),
  );
}

const compareAt = (id: string, param: string) =>
  `/report/${encodeURIComponent(id)}/compare/${encodeURIComponent(param)}`;

describe('the comparison proxy', () => {
  it('lets a comparison the report holds through untouched', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = comparisonAnswer(compareAt(REPORT, CHANGED));

    // Assert
    expect(answer).toEqual({ kind: 'pass' });
  });

  it('answers a key the report does not hold with a 404', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = comparisonAnswer(compareAt(REPORT, 'atoms__desktop__light__nope'));

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });

  it('answers a comparison in a report that does not exist with a 404', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = comparisonAnswer(compareAt('nothing__here', CHANGED));

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });

  // The modal never frames an a11y variant, so its address cannot open one —
  // and a 404 is what keeps that from being a blank dialog instead.
  it('answers an accessibility variant with a 404', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = comparisonAnswer(compareAt(REPORT, A11Y));

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });

  it('redirects a bare story id onto its key, keeping the query', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = comparisonAnswer(
      compareAt(REPORT, 'atoms-prose--default'),
      '?mode=slider',
    );

    // Assert
    expect(answer).toEqual({
      kind: 'redirect',
      to: `${compareAt(REPORT, CHANGED)}?mode=slider`,
    });
  });

  it('answers a malformed escape as a miss rather than throwing', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = comparisonAnswer(`/report/${REPORT}/compare/%`);

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });

  it('answers a report whose summary will not parse with a 404', () => {
    // Arrange
    dataDirWith(REPORT);

    // Act
    const answer = comparisonAnswer(compareAt(REPORT, CHANGED));

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });

  it('stays out of the way when there is no reports tree to read', () => {
    // Arrange
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-proxy-')));
    temporaryDirs.push(dir);
    process.env.VISUAL_DIFF_DATA_DIR = dir;

    // Act
    const answer = comparisonAnswer(compareAt(REPORT, CHANGED));

    // Assert
    expect(answer).toEqual({ kind: 'pass' });
  });
});

describe('a link written before comparisons had paths', () => {
  it('redirects ?story and ?mode onto the comparison path', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = reportAnswer(`/report/${REPORT}`, `?story=${CHANGED}&mode=slider`);

    // Assert
    expect(answer).toEqual({
      kind: 'redirect',
      to: `${compareAt(REPORT, CHANGED)}?mode=slider`,
    });
  });

  it('drops a mode that is not one', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = reportAnswer(`/report/${REPORT}`, `?story=${CHANGED}&mode=sideways`);

    // Assert
    expect(answer).toEqual({ kind: 'redirect', to: compareAt(REPORT, CHANGED) });
  });

  it('leaves a report link with no story alone', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = reportAnswer(`/report/${REPORT}`, '?bucket=changed');

    // Assert
    expect(answer).toEqual({ kind: 'pass' });
  });

  it('still answers a missing report with a 404 before reading the query', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = reportAnswer('/report/nothing__here', `?story=${CHANGED}`);

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });
});

/**
 * Which answer a path is asked for. Each answer has its own cases above; these
 * only say which one `answerFor` hands the path to.
 */
describe('the answer a path is asked for', () => {
  it('answers a set this instance lacks as missing', () => {
    // Arrange
    setsDirWith('main-2026-08-17');

    // Act
    const answer = answerFor('/set/never-captured', '');

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });

  it('lets a set this instance holds through', () => {
    // Arrange
    setsDirWith('main-2026-08-17');

    // Act
    const answer = answerFor('/set/main-2026-08-17', '');

    // Assert
    expect(answer).toEqual({ kind: 'pass' });
  });

  // The set's own check calls every shot path a miss, since `<label>/shot/<key>`
  // is no label: only a shot that passes shows the shot was asked.
  it('lets a shot the held set holds through', () => {
    // Arrange
    shotDirWith('main-2026-10-16', SHOT);

    // Act
    const answer = answerFor(`/set/main-2026-10-16/shot/${SHOT}`, '');

    // Assert
    expect(answer).toEqual({ kind: 'pass' });
  });

  it('judges a shot view by the shot, not by the set', () => {
    // Arrange
    shotDirWith('main-2026-10-16', SHOT);

    // Act
    const answer = answerFor(
      '/set/main-2026-10-16/shot/atoms__desktop__dark__atoms-badge--accent',
      '',
    );

    // Assert
    // The set is held, so only the shot can make this a miss.
    expect(answer).toEqual({ kind: 'missing' });
  });

  it('hands a comparison path to the comparison, query and all', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = answerFor(compareAt(REPORT, 'atoms-prose--default'), '?mode=slider');

    // Assert
    expect(answer).toEqual({
      kind: 'redirect',
      to: `${compareAt(REPORT, CHANGED)}?mode=slider`,
    });
  });

  it('hands a report path to the report, redirecting an old ?story= link', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = answerFor(`/report/${REPORT}`, `?story=${CHANGED}&mode=slider`);

    // Assert
    expect(answer).toEqual({
      kind: 'redirect',
      to: `${compareAt(REPORT, CHANGED)}?mode=slider`,
    });
  });

  it('answers more after a report id that is not a comparison as missing', () => {
    // Arrange
    reportWithVariants();

    // Act
    const answer = answerFor(`/report/${REPORT}/elsewhere`, '');

    // Assert
    expect(answer).toEqual({ kind: 'missing' });
  });
});

/**
 * What a request gets back: nothing, so the route answers as it always did; a
 * 307 to the one address; or the not-found page under the address followed, with
 * a 404 on it.
 */
describe('the proxy’s response', () => {
  const ORIGIN = 'http://localhost:3300';
  const requestFor = (address: string) => new NextRequest(new URL(address, ORIGIN));

  it('lets a report that exists through with no response of its own', () => {
    // Arrange
    reportWithVariants();

    // Act
    const response = proxy(requestFor(`/report/${REPORT}`));

    // Assert
    expect(response).toBeUndefined();
  });

  it('redirects an old ?story= link with a 307 to the comparison’s address', () => {
    // Arrange
    reportWithVariants();

    // Act
    const response = proxy(requestFor(`/report/${REPORT}?story=${CHANGED}&mode=slider`));

    // Assert
    expect(response?.status).toBe(307);
    expect(response?.headers.get('location')).toBe(
      `${ORIGIN}${compareAt(REPORT, CHANGED)}?mode=slider`,
    );
  });

  it('answers a miss with the not-found page and a 404, keeping the address', () => {
    // Arrange
    reportWithVariants();

    // Act
    const response = proxy(requestFor('/report/nothing__here'));

    // Assert
    expect(response?.status).toBe(404);
    expect(response?.headers.get('x-middleware-rewrite')).toBe(`${ORIGIN}/_not-found`);
    expect(response?.headers.get('location')).toBeNull();
  });
});
