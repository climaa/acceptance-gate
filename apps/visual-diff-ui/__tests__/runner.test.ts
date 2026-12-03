import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { EXIT, HOST } from '@gate/visual-diff/policy';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSOLE_MOUNT, DATA_MOUNT, REPO_MOUNT } from '../lib/docker';
import { BASELINE_ENV, CANONICAL_LABEL } from '../lib/baselines';
import { describeCheckout } from '../lib/git';
import { NO_CHECKOUT, STORYBOOK_FAILED, WORKTREE_LOCKED } from '../lib/refusals';
import { SummarySchema } from '../lib/summary';
import { compareSets, readSet, runJob } from '../lib/runner';

/**
 * The runner: comparing two shot trees, and promoting a report's candidates
 * into the data directory's baselines.
 *
 * The shots are the committed fixture's — a real regression captured in the
 * pinned container — laid out as two capture sets. A generated PNG would prove
 * the arithmetic; these prove the pipeline reads what the differ writes.
 *
 * The confinement check runs around the whole file: `packages/visual-diff`'s
 * committed corpus and this app's committed fixtures are digested before the
 * first test and after the last, and a single byte of difference fails the
 * suite. That corpus is what the gate exists to protect, and one escaped write
 * would corrupt it silently.
 */

const REPO_ROOT = path.resolve(process.cwd(), '..', '..');
const VISUAL_DIFF = path.join(REPO_ROOT, 'packages', 'visual-diff');
const REAL_BASELINES = path.join(VISUAL_DIFF, '__baselines__');
/** The differ's per-run output tree. This app must never be why one appears —
 *  nor why an existing one changes, which is the half a bare existence check
 *  could not see. */
const REAL_ARTIFACTS = path.join(VISUAL_DIFF, '.visual-diff');
const COMMITTED_FIXTURES = path.join(process.cwd(), 'fixtures');
const FIXTURE_REPORT = 'main-2026-08-17__main-2026-08-13';
const FIXTURE_SHOTS = path.join(COMMITTED_FIXTURES, 'reports', FIXTURE_REPORT, 'shots');

const temporaryDirs: string[] = [];
const silent = () => {};

/**
 * The budget for a case that really compares pixels.
 *
 * Vitest's default is 5s, which is not a figure anyone here chose — and the four
 * cases below spend 1.8–2.6s of it decoding the committed fixture shots and
 * running pixelmatch over them, on an idle machine. That leaves no headroom, so
 * they failed in CI the first time this app's suite ran beside a busier one: the
 * `test` task builds every package in parallel, and the contention alone was
 * enough. Measured identical on `main`, so the fragility is the default's rather
 * than any one branch's.
 *
 * 20s held until the CI test task grew around it: with v8 coverage on and eleven
 * workspaces' suites sharing a four-core runner, this file alone took 60s on a
 * green `main` (3.6s here, idle), and the first case to compare pixels — which
 * also pays the worker's cold start — went past 20s twice in a day, on branches
 * that never touched this app. 60s is that measured file time, not a guess.
 *
 * Raised only for the cases that do the work, never globally. A test that hangs
 * should still fail, and the other 570-odd here have no business taking five
 * seconds.
 */
const PIXEL_WORK_MS = 60_000;

function makeDataDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-runner-'));
  temporaryDirs.push(dir);

  return dir;
}

/** Every file under `dir`, as one digest of names and bytes. */
function digest(dir: string): string {
  const hash = crypto.createHash('sha256');

  for (const name of fs.readdirSync(dir, { recursive: true }).sort()) {
    const file = path.join(dir, String(name));
    hash.update(String(name));
    if (fs.statSync(file).isFile()) hash.update(fs.readFileSync(file));
  }

  return hash.digest('hex');
}

/** The fixture's shots of one kind, keyed by variant. */
function fixtureShots(kind: 'baseline' | 'candidate' | 'diff'): Map<string, Buffer> {
  const suffix = `.${kind}.png`;

  return new Map(
    fs
      .readdirSync(FIXTURE_SHOTS)
      .filter((name) => name.endsWith(suffix))
      .map((name) => [
        name.slice(0, -suffix.length),
        fs.readFileSync(path.join(FIXTURE_SHOTS, name)),
      ]),
  );
}

/** A capture set's shot tree: `<dataDir>/sets/<label>/<variantKey>.png`. */
function seedSet(dataDir: string, label: string, shots: ReadonlyMap<string, Buffer>) {
  const dir = path.join(dataDir, 'sets', label);
  fs.mkdirSync(dir, { recursive: true });

  for (const [key, bytes] of shots) fs.writeFileSync(path.join(dir, `${key}.png`), bytes);
}

/**
 * A token ledger beside one of a set's shots, as a console capture writes it.
 *
 * One element with one padding, which is all a pairing needs to have something to
 * say. The scale is written out rather than read from `tokens.css`: what a ledger
 * holds is what a capture measured, and these cases are about pairing two of them.
 */
function seedLedger(dataDir: string, label: string, key: string, px: number) {
  const ledger = {
    schema: 1,
    key,
    origin: 'document',
    scale: { '--space-1': 4, '--space-2': 8, '--space-4': 16 },
    elements: [
      {
        path: 'ds-dialog/ds-btn:2',
        label: 'button "Keep it open"',
        rect: [280.27, 462.91, 106.19, 30],
        readings: [
          {
            property: 'padding-right',
            px,
            authored: `${px}px`,
            origin: px === 16 ? 'regular' : 'user-agent',
            token: px === 16 ? '--space-4' : '--space-1',
            classification: px === 16 ? 'raw-on-scale' : 'off-scale',
          },
        ],
      },
    ],
  };

  fs.writeFileSync(
    path.join(dataDir, 'sets', label, `${key}.ledger.json`),
    `${JSON.stringify(ledger, null, 2)}\n`,
  );
}

/** One report's `summary.json`, as the bytes on disk. */
const summaryBytes = (dataDir: string, reportId: string) =>
  fs.readFileSync(path.join(dataDir, 'reports', reportId, 'summary.json'), 'utf8');

/** The two committed trees this app must never write into, as one digest. */
const committedTrees = () => `${digest(REAL_BASELINES)}:${digest(COMMITTED_FIXTURES)}`;

/** What a tree that is not there digests as. Distinct from any real digest, so
 *  "there was none" and "there is one now" can never compare equal. */
const ABSENT = 'absent';

/**
 * The differ's artifact tree, as a digest — or {@link ABSENT}.
 *
 * Unlike the two committed trees, this one legitimately may or may not be there
 * before the suite starts: the CLI writes it on every real run, it is gitignored,
 * and a reviewer who ran a capture an hour ago still has one. So it is compared
 * BEFORE against AFTER rather than asserted absent, which is what this check
 * always meant — this app must not be why one appears.
 *
 * Asserted absolutely, it failed on a tree the suite never opened, and reported
 * that as this app writing into the repo. Four times in one session, each time
 * costing a hunt for a defect that was not there; a check that cries wolf is one
 * a reader learns to clear rather than to read.
 */
function artifactTree(): string {
  return fs.existsSync(REAL_ARTIFACTS) ? digest(REAL_ARTIFACTS) : ABSENT;
}

let committed: string;
let artifacts: string;

beforeAll(() => {
  committed = committedTrees();
  artifacts = artifactTree();
});

/**
 * Why a cached `test` cannot answer for the guard below.
 *
 * `turbo.json`'s `test` task is cached, and the tree this guard watches is
 * gitignored, so it is in no input set: a replay reports a pass for a state the
 * digests never saw. Measured 2026-08-29 — the key is byte-identical across that
 * tree going from absent to populated.
 *
 * That is a fact about the cache rather than a hazard. A cache hit means this
 * suite did not run, so it wrote nothing and the claim holds vacuously. The
 * cache only hits when the inputs are unchanged, and a write that was not there
 * before needs changed behaviour, which needs changed source or dependencies,
 * which moves the key.
 *
 * What the argument rests on is one line of this file: the suite fakes `spawn`,
 * so the real differ never runs and nothing outside this app's own code can
 * write there. Spawn it for real and the reasoning lapses — `test` would then
 * want `cache: false`, because a writer that only sometimes fires can be locked
 * into a green. `turbo.json` is strict JSON and takes no comments, which is why
 * this one lives here.
 */
afterAll(() => {
  const after = committedTrees();
  const artifactsAfter = artifactTree();
  for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true });

  expect(after).toBe(committed);
  // Unchanged, not absent: creating one moves this off `ABSENT`, and writing
  // into one that was already there moves its digest. Both are this app having
  // written where it must not.
  expect(artifactsAfter).toBe(artifacts);
});

describe('compareSets', () => {
  it(
    'writes a report the console can read back',
    async () => {
      const dir = makeDataDir();
      seedSet(dir, 'set-a', fixtureShots('baseline'));
      seedSet(dir, 'set-b', fixtureShots('candidate'));

      const outcome = await compareSets(
        dir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        silent,
      );

      expect(outcome).toEqual({ exitCode: 1, reportId: 'set-a__set-b' });
      const summary = SummarySchema.parse(
        JSON.parse(
          fs.readFileSync(
            path.join(dir, 'reports', 'set-a__set-b', 'summary.json'),
            'utf8',
          ),
        ),
      );
      expect(summary.counts.changed).toBe(6);
    },
    PIXEL_WORK_MS,
  );

  it(
    'writes the three shots a reviewer compares, per changed variant',
    async () => {
      const dir = makeDataDir();
      seedSet(dir, 'set-a', fixtureShots('baseline'));
      seedSet(dir, 'set-b', fixtureShots('candidate'));

      await compareSets(
        dir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        silent,
      );

      const shots = fs.readdirSync(path.join(dir, 'reports', 'set-a__set-b', 'shots'));
      const key = 'atoms__desktop__light__atoms-prose--default';
      expect(shots).toContain(`${key}.baseline.png`);
      expect(shots).toContain(`${key}.candidate.png`);
      expect(shots).toContain(`${key}.diff.png`);
    },
    PIXEL_WORK_MS,
  );

  it('reports a candidate with no baseline as added, and a baseline with no candidate as removed', async () => {
    const dir = makeDataDir();
    const shots = fixtureShots('candidate');
    const [first, second] = [...shots.keys()];
    seedSet(dir, 'set-a', new Map([[first!, shots.get(first!)!]]));
    seedSet(dir, 'set-b', new Map([[second!, shots.get(second!)!]]));

    await compareSets(
      dir,
      { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
      silent,
    );

    const summary = SummarySchema.parse(
      JSON.parse(
        fs.readFileSync(
          path.join(dir, 'reports', 'set-a__set-b', 'summary.json'),
          'utf8',
        ),
      ),
    );
    expect(summary.counts).toMatchObject({ added: 1, removed: 1 });
  });

  it('refuses a set that holds no shots, naming it', async () => {
    const dir = makeDataDir();
    seedSet(dir, 'set-a', fixtureShots('baseline'));

    const refusal = compareSets(
      dir,
      { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
      silent,
    );

    await expect(refusal).rejects.toThrow(/set-b/);
  });

  it(
    'ignores a file whose name is not a variant key, and says so',
    async () => {
      const dir = makeDataDir();
      const lines: string[] = [];
      seedSet(dir, 'set-a', fixtureShots('baseline'));
      seedSet(dir, 'set-b', fixtureShots('candidate'));
      fs.writeFileSync(path.join(dir, 'sets', 'set-b', 'notes.txt'), 'not a shot');

      await compareSets(
        dir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        (line) => lines.push(line),
      );

      expect(lines.join('\n')).toContain('notes.txt');
    },
    PIXEL_WORK_MS,
  );
});

describe('compareSets against the committed corpus', () => {
  // The point of offering the corpus at all: a reviewer who has just captured
  // wants to know what their shots did to the corpus CI compares against, not
  // what they did to yesterday's capture.
  //
  // The corpus lives in the CHECKOUT, so this is the one label that resolves
  // outside the data directory. Read-only: the assertions below, and the
  // suite-wide digest around this whole file, are what hold that.
  it(
    'reads the corpus as the baseline side of a compare',
    async () => {
      const dir = makeDataDir();
      seedSet(dir, 'candidate-set', fixtureShots('candidate'));

      const outcome = await compareSets(
        dir,
        { mode: 'compare', baseline: CANONICAL_LABEL, candidate: 'candidate-set' },
        silent,
      );

      expect(outcome.reportId).toBe(`${CANONICAL_LABEL}__candidate-set`);
      const summary = SummarySchema.parse(
        JSON.parse(
          fs.readFileSync(
            path.join(
              dir,
              'reports',
              `${CANONICAL_LABEL}__candidate-set`,
              'summary.json',
            ),
            'utf8',
          ),
        ),
      );
      // Every fixture shot has a baseline in the real corpus, so nothing is `added`
      // — which is what proves the corpus was the tree that was read.
      expect(summary.counts.added).toBe(0);
    },
    PIXEL_WORK_MS,
  );

  // A console capture writes a token ledger beside every shot. Pairing them is a later
  // step's; reading a set must already know them for what they are.
  it(
    'reads the token ledgers beside a set’s shots without calling them ignored',
    async () => {
      const dir = makeDataDir();
      const lines: string[] = [];
      const shots = fixtureShots('candidate');
      seedSet(dir, 'set-a', shots);
      seedSet(dir, 'set-b', shots);
      const [key] = [...shots.keys()];
      fs.writeFileSync(
        path.join(dir, 'sets', 'set-b', `${key}.ledger.json`),
        '{"schema":1}\n',
      );

      await compareSets(
        dir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        (line) => lines.push(line),
      );

      expect(lines.join('\n')).not.toContain('ignored');
    },
    PIXEL_WORK_MS,
  );

  it('collects a set’s ledgers by variant key, beside its shots', () => {
    const dir = makeDataDir();
    const shots = fixtureShots('candidate');
    seedSet(dir, 'set-b', shots);
    const [key] = [...shots.keys()];
    fs.writeFileSync(
      path.join(dir, 'sets', 'set-b', `${key}.ledger.json`),
      '{"schema":1}\n',
    );

    const set = readSet(dir, 'set-b', silent);

    expect({ shots: set.shots.size, ledgers: [...set.ledgers.keys()] }).toEqual({
      shots: shots.size,
      ledgers: [key],
    });
  });

  // `BASELINE_ENV.json` sits beside the shots. Reporting it as an ignored file
  // every time the corpus is compared would name a file that belongs there.
  it(
    'says nothing about the host stamp beside the shots',
    async () => {
      const dir = makeDataDir();
      const lines: string[] = [];
      seedSet(dir, 'candidate-set', fixtureShots('candidate'));

      await compareSets(
        dir,
        { mode: 'compare', baseline: CANONICAL_LABEL, candidate: 'candidate-set' },
        (line) => lines.push(line),
      );

      expect(lines.join('\n')).not.toContain(BASELINE_ENV);
    },
    PIXEL_WORK_MS,
  );
});

/**
 * What the spacing did, beside what the pixels did.
 *
 * A report records this and the comparison records the bucket, and the two never
 * meet: `compare.mjs` is not reached from here, and a ledger that moved changes no
 * exit code. The byte-identical case below is what holds that apart — a reading is
 * reference beside a comparison, the way a design board is.
 */
describe('the ledger reports beside a compare', () => {
  const compare = (dir: string) =>
    compareSets(dir, { mode: 'compare', baseline: 'set-a', candidate: 'set-b' }, silent);

  /** Two sets of the same shots, with whichever ledgers a case asks for. */
  function seedPair(ledgers: { before?: number; after?: number }): {
    dir: string;
    key: string;
  } {
    const dir = makeDataDir();
    const shots = fixtureShots('candidate');
    const key = [...shots.keys()][0]!;
    seedSet(dir, 'set-a', shots);
    seedSet(dir, 'set-b', shots);
    if (ledgers.before !== undefined) seedLedger(dir, 'set-a', key, ledgers.before);
    if (ledgers.after !== undefined) seedLedger(dir, 'set-b', key, ledgers.after);

    return { dir, key };
  }

  const ledgerReport = (dir: string, key: string) =>
    JSON.parse(
      fs.readFileSync(
        path.join(dir, 'reports', 'set-a__set-b', 'ledger', `${key}.json`),
        'utf8',
      ),
    ) as Record<string, unknown>;

  it(
    'pairs the two sides and writes what moved, under the report’s own ledger/',
    async () => {
      const { dir, key } = seedPair({ before: 16, after: 6 });

      await compare(dir);

      expect(ledgerReport(dir, key)).toMatchObject({
        schema: 1,
        key,
        mode: 'changed',
        changes: [
          {
            label: 'button "Keep it open"',
            property: 'padding-right',
            change: 'changed',
            before: { px: 16, token: '--space-4' },
            after: { px: 6, token: '--space-1' },
            rect: [280.27, 462.91, 106.19, 30],
          },
        ],
      });
    },
    PIXEL_WORK_MS,
  );

  // The corpus is committed rather than captured, so it carries no ledgers at all —
  // which is the compare a reviewer runs most often. One side is still worth
  // reading: it says which values are not design tokens.
  it(
    'reads a set whose other side measured nothing as after-only',
    async () => {
      const { dir, key } = seedPair({ after: 6 });

      await compare(dir);

      expect(ledgerReport(dir, key)).toMatchObject({
        mode: 'after-only',
        changes: [{ property: 'padding-right', change: 'present', before: null }],
      });
    },
    PIXEL_WORK_MS,
  );

  it(
    'writes no ledger directory at all when neither set measured one',
    async () => {
      const { dir } = seedPair({});

      await compare(dir);

      expect(fs.existsSync(path.join(dir, 'reports', 'set-a__set-b', 'ledger'))).toBe(
        false,
      );
    },
    PIXEL_WORK_MS,
  );

  /**
   * The whole point of pairing in the report writer rather than in `compare.mjs`.
   *
   * A reading is reference beside a comparison: it carries no bucket and moves no
   * exit code. Asserted on the BYTES rather than on the parsed counts, because
   * `summary.json` is what the console reads back and what a reviewer diffs — a
   * field order that moved is a change to it too.
   */
  it(
    'leaves summary.json byte-identical to the same compare without ledgers',
    async () => {
      const withLedgers = seedPair({ before: 16, after: 6 });
      const without = seedPair({});

      await compare(withLedgers.dir);
      await compare(without.dir);

      expect(summaryBytes(withLedgers.dir, 'set-a__set-b')).toBe(
        summaryBytes(without.dir, 'set-a__set-b'),
      );
    },
    PIXEL_WORK_MS,
  );

  // The same bulkhead the capture puts around the ledger: a sidecar that will not
  // parse costs its own panel and nothing else. The report and the exit code are
  // the shots' and axe's alone, and they are already written by the time this runs.
  it(
    'names a ledger it could not read and keeps the report it already wrote',
    async () => {
      const lines: string[] = [];
      const { dir, key } = seedPair({ after: 6 });
      fs.writeFileSync(path.join(dir, 'sets', 'set-b', `${key}.ledger.json`), 'not json');

      const outcome = await compareSets(
        dir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        (line) => lines.push(line),
      );

      expect(outcome.reportId).toBe('set-a__set-b');
      expect(lines.join('\n')).toContain(key);
      expect(
        fs.existsSync(path.join(dir, 'reports', 'set-a__set-b', 'summary.json')),
      ).toBe(true);
    },
    PIXEL_WORK_MS,
  );
});

describe('runJob', () => {
  it(
    'routes a compare request to the comparer',
    async () => {
      const dir = makeDataDir();
      seedSet(dir, 'set-a', fixtureShots('baseline'));
      seedSet(dir, 'set-b', fixtureShots('candidate'));

      const outcome = await runJob(
        dir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        silent,
      );

      expect(outcome.reportId).toBe('set-a__set-b');
    },
    PIXEL_WORK_MS,
  );
});

/**
 * The one mode that reaches for a browser, so the one that is spawned rather
 * than composed: the work has to happen inside the pinned image, and what
 * crosses that boundary is argv. What is asserted here is the argv this app
 * composes — the two processes it starts, in order, and the mounts it hands the
 * container. What those processes then do is `scripts/capture-set.mjs` and the
 * differ's own, exercised by a real container run rather than by a mock of one.
 */
describe('runCheck', () => {
  /** Every process `runCheck` started, in order. */
  let started: { command: string; args: string[]; cwd: unknown }[] = [];
  /** What the next spawn should exit with, shifted per call. */
  let exits: number[] = [];

  beforeEach(() => {
    started = [];
    exits = [];
  });

  /** `child_process.spawn`, replaced for the length of one case: a child that
   *  writes nothing and closes with the code the case queued. */
  async function withSpawn(
    run: (runner: typeof import('../lib/runner')) => Promise<void>,
  ) {
    vi.resetModules();
    // Only `spawn` is faked. `execFileSync` is what `describeCheckout` reads git
    // with, and a stub for it would hand the container a provenance this repo
    // never claimed — which is one of the things these cases assert.
    const real =
      await vi.importActual<typeof import('node:child_process')>('node:child_process');
    vi.doMock('node:child_process', () => ({
      ...real,
      spawn: (command: string, args: string[], options?: { cwd?: unknown }) => {
        started.push({ command, args, cwd: options?.cwd });
        const child = new EventEmitter() as EventEmitter & {
          stdout: Readable;
          stderr: Readable;
        };
        child.stdout = Readable.from([]);
        child.stderr = Readable.from([]);
        queueMicrotask(() => child.emit('close', exits.shift() ?? 0));

        return child;
      },
    }));

    try {
      await run(await import('../lib/runner'));
    } finally {
      vi.doUnmock('node:child_process');
      vi.resetModules();
    }
  }

  const capture = () => started[1];

  // The build first, and every run: "looks stale" is an mtime comparison against
  // every story file, and a capture of a build one commit behind is a report
  // about code nobody is looking at.
  it('builds storybook before it captures', async () => {
    const dir = makeDataDir();

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
    });

    expect(started).toHaveLength(2);
    expect(started[0]).toMatchObject({
      command: 'pnpm',
      args: ['--filter', '@gate/storybook', 'build'],
    });
  });

  // Characterization for the served repository (step 4a): with no
  // VISUAL_DIFF_SERVED_ROOT, the build runs in the checkout this console sits in —
  // the parent's own root, the path it has always used.
  it('builds storybook in its own checkout when no repository is named', async () => {
    const dir = makeDataDir();

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
    });

    expect(started[0]?.cwd).toBe(REPO_ROOT);
  });

  // A named repository is the one built, wherever the console runs from.
  it('builds storybook in the served repository when one is named', async () => {
    const dir = makeDataDir();
    const served = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
    temporaryDirs.push(served);
    fs.writeFileSync(path.join(served, 'pnpm-workspace.yaml'), 'packages: []\n');
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', served);

    try {
      await withSpawn(async ({ runCheck }) => {
        await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
      });
    } finally {
      vi.unstubAllEnvs();
    }

    expect(started[0]?.cwd).toBe(served);
  });

  // Inventory C5: `@torn/storybook-native` has no `build` script, only
  // `build-storybook`; the entry names it and the build runs that.
  it('builds each Storybook with the script its entry names', async () => {
    // Arrange
    const dir = makeDataDir();
    vi.stubEnv(
      'VISUAL_DIFF_CONFIG',
      JSON.stringify({
        ...JSON.parse(process.env.VISUAL_DIFF_CONFIG ?? '{}'),
        storybooks: [
          { filter: '@child/storybook', static: 'a' },
          { filter: '@child/storybook-native', static: 'b', script: 'build-storybook' },
        ],
      }),
    );

    // Act
    try {
      await withSpawn(async ({ runCheck }) => {
        await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
      });
    } finally {
      vi.unstubAllEnvs();
    }

    // Assert
    expect(started.slice(0, 2).map((spawned) => spawned.args)).toEqual([
      ['--filter', '@child/storybook', 'build'],
      ['--filter', '@child/storybook-native', 'build-storybook'],
    ]);
  });

  // A variable naming a directory that is no checkout refuses, rather than
  // falling back to the console's own repository and capturing the wrong one.
  it('refuses when the named repository is not a checkout', async () => {
    const dir = makeDataDir();
    const lines: string[] = [];
    const notACheckout = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
    temporaryDirs.push(notACheckout);
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', notACheckout);

    try {
      await withSpawn(async ({ runCheck }) => {
        const outcome = await runCheck(
          dir,
          { mode: 'capture', label: 'main-2026-08-17' },
          (line) => lines.push(line),
        );

        expect(outcome.exitCode).toBe(EXIT.broken);
      });
    } finally {
      vi.unstubAllEnvs();
    }

    expect(started).toHaveLength(0);
    expect(lines).toContain(NO_CHECKOUT);
  });

  // The build writes a line per asset, some two thousand of them, so its output
  // is held back — and released only when it is the thing the reviewer needs.
  it('keeps the build quiet when it succeeds', async () => {
    const dir = makeDataDir();
    const lines: string[] = [];

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, (line) =>
        lines.push(line),
      );
    });

    expect(lines).toContain('building storybook');
    expect(lines.join('\n')).not.toContain('storybook-static/assets');
  });

  // A build that failed leaves nothing to capture against, and the capture never
  // starts — rather than starting and reporting the missing build itself.
  it('does not capture when the build failed', async () => {
    const dir = makeDataDir();
    const lines: string[] = [];
    exits = [1];

    await withSpawn(async ({ runCheck }) => {
      const outcome = await runCheck(
        dir,
        { mode: 'capture', label: 'main-2026-08-17' },
        (line) => lines.push(line),
      );

      expect(outcome.exitCode).toBe(EXIT.broken);
    });

    expect(started).toHaveLength(1);
    expect(lines).toContain(STORYBOOK_FAILED);
  });

  // The whole point of the mode on a developer's machine: `check` guards its
  // host, so the console borrows the image the baselines came from instead of
  // handing over a command to paste.
  it('runs the capture inside the pinned container', async () => {
    const dir = makeDataDir();

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
    });

    expect(capture()?.command).toBe('docker');
    expect(capture()?.args).toContain(HOST.image);
    expect(capture()?.args.join(' ')).toContain(`${REPO_ROOT}:${REPO_MOUNT}`);
    expect(capture()?.args.join(' ')).toContain(`${dir}:${DATA_MOUNT}`);
  });

  // Two mounts, not one: `VISUAL_DIFF_DATA_DIR` may point anywhere, and a path
  // that only works when it happens to sit inside the checkout is a trap that
  // springs the first time it does not.
  it('addresses both directories by their mount, never by their host path', async () => {
    const dir = makeDataDir();

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
    });

    const args = capture()?.args ?? [];
    expect(args[args.indexOf('--root') + 1]).toBe(REPO_MOUNT);
    expect(args[args.indexOf('--data-dir') + 1]).toBe(DATA_MOUNT);
  });

  // `--filter` is the differ's own flag and the run panel spells it verbatim; a
  // field the console shows and the runner drops would be a lie about what it
  // just ran. An empty box is not a filter — `check` reads any filter as "only
  // stories matching this", and the empty string would match nothing.
  // One `--filter` per component the reviewer ticked, which is what the panel now
  // composes and `matchesFilter` reads as a union. Nothing ticked passes no flag:
  // the differ reads an absent filter as the whole corpus.
  it.each([
    [['atoms-button'], ['atoms-button']],
    [
      ['atoms-button', 'molecules-card'],
      ['atoms-button', 'molecules-card'],
    ],
    [[], []],
    [undefined, []],
  ])('passes --filter %j as %j', async (filter, expected) => {
    const dir = makeDataDir();

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17', filter }, silent);
    });

    const args = capture()?.args ?? [];
    const passed = args.filter((_, index) => args[index - 1] === '--filter');
    expect(passed).toEqual(expected);
  });

  // Git is the host's answer: the container has no `.git` worth reading and may
  // have no `git` at all, and a set's provenance is not a thing to guess.
  it('hands the container the checkout git described', async () => {
    const dir = makeDataDir();
    const checkout = describeCheckout(REPO_ROOT);

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
    });

    const args = capture()?.args ?? [];
    expect(args[args.indexOf('--sha') + 1]).toBe(checkout?.sha);
    expect(args[args.indexOf('--branch') + 1]).toBe(checkout?.branch);
    // The third fact git answers, and the one that went unasserted while
    // `capture-set.mjs` read it as a switch and recorded every real capture
    // clean. Asserted as the string the script has to parse, not as a boolean:
    // argv carries no types, and that gap is where the defect lived.
    expect(args[args.indexOf('--dirty') + 1]).toBe(String(checkout?.dirty));
  });

  // The script is the console's own (D14), on its own mount, and it is handed the
  // served repository's differ to run (D8 (c)): never the served root's copy of
  // the script, which a child need not have and the console does not trust.
  it('runs the console’s own script against the served differ', async () => {
    const dir = makeDataDir();

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
    });

    const args = capture()?.args ?? [];
    expect(args).toContain(`${CONSOLE_MOUNT}/capture-set.mjs`);
    expect(args.join(' ')).toContain(
      `${path.join(process.cwd(), 'scripts')}:${CONSOLE_MOUNT}:ro`,
    );
    expect(args[args.indexOf('--differ') + 1]).toBe(`${REPO_MOUNT}/packages/visual-diff`);
  });

  describe('the served worktree’s lock (D12)', () => {
    const lockOf = (lockDir: string) =>
      path.join(lockDir, `${path.basename(REPO_ROOT)}.lock`);

    // A live holder is the morning sync resetting the tree, or another capture of
    // it: refused by name, not queued, and nothing is built.
    it('refuses while a live process holds it', async () => {
      const dir = makeDataDir();
      const lockDir = makeDataDir();
      fs.mkdirSync(lockOf(lockDir));
      fs.writeFileSync(path.join(lockOf(lockDir), 'pid'), `${process.pid}\n`);
      vi.stubEnv('VISUAL_DIFF_LOCK_DIR', lockDir);
      const lines: string[] = [];

      try {
        await withSpawn(async ({ runCheck }) => {
          const outcome = await runCheck(
            dir,
            { mode: 'capture', label: 'main-2026-08-17' },
            (line) => lines.push(line),
          );

          expect(outcome.exitCode).toBe(EXIT.broken);
        });
      } finally {
        vi.unstubAllEnvs();
      }

      expect(started).toHaveLength(0);
      expect(lines).toContain(WORKTREE_LOCKED);
      expect(fs.existsSync(lockOf(lockDir))).toBe(true);
    });

    // Taken for the build and the capture, and gone when the job is: the next
    // morning sync must find the tree free.
    it('holds it for the job and releases it after', async () => {
      const dir = makeDataDir();
      const lockDir = makeDataDir();
      vi.stubEnv('VISUAL_DIFF_LOCK_DIR', lockDir);
      const heldDuring: boolean[] = [];

      try {
        await withSpawn(async ({ runCheck }) => {
          const job = runCheck(
            dir,
            { mode: 'capture', label: 'main-2026-08-17' },
            silent,
          );
          heldDuring.push(fs.existsSync(path.join(lockOf(lockDir), 'pid')));
          await job;
        });
      } finally {
        vi.unstubAllEnvs();
      }

      expect(heldDuring).toEqual([true]);
      expect(started).toHaveLength(2);
      expect(fs.existsSync(lockOf(lockDir))).toBe(false);
    });
  });

  // Labels are date-shaped, so a second capture on one day asks for a name that
  // is taken. Neither set is lost and neither is overwritten.
  it('suffixes a label this instance has already captured', async () => {
    const dir = makeDataDir();
    seedSet(dir, 'main-2026-08-17', fixtureShots('baseline'));

    await withSpawn(async ({ runCheck }) => {
      await runCheck(dir, { mode: 'capture', label: 'main-2026-08-17' }, silent);
    });

    const args = capture()?.args ?? [];
    expect(args[args.indexOf('--label') + 1]).toBe('main-2026-08-17-2');
  });

  // The belt to the local gate's braces: a console started from outside a
  // checkout has no Storybook to build and no baselines to compare against, and
  // says which is missing rather than starting a build in someone's home
  // directory.
  it('refuses outright when it is not running inside a checkout', async () => {
    const dir = makeDataDir();
    const lines: string[] = [];

    await withSpawn(async ({ runCheck }) => {
      const outcome = await runCheck(
        dir,
        { mode: 'capture', label: 'main-2026-08-17' },
        (line) => lines.push(line),
        os.tmpdir(),
      );

      expect(outcome.exitCode).toBe(EXIT.broken);
    });

    expect(started).toHaveLength(0);
    expect(lines).toContain(NO_CHECKOUT);
  });
});

describe('confinement', () => {
  it(
    'lands a whole compare inside the data dir, leaving the repo untouched',
    async () => {
      const dir = makeDataDir();
      seedSet(dir, 'set-a', fixtureShots('baseline'));
      seedSet(dir, 'set-b', fixtureShots('candidate'));
      const before = committedTrees();
      const artifactsBefore = artifactTree();

      await compareSets(
        dir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        silent,
      );

      // The effect is visible, and it is inside the temporary directory: the
      // report the compare wrote.
      expect(
        fs.existsSync(path.join(dir, 'reports', 'set-a__set-b', 'summary.json')),
      ).toBe(true);
      expect(committedTrees()).toBe(before);
      // Unchanged rather than absent, for the reason `artifactTree` gives: the
      // differ's own artifacts are gitignored and a reviewer who ran a capture an
      // hour ago still has some. What this case is about is whether THIS run put
      // anything there.
      expect(artifactTree()).toBe(artifactsBefore);
    },
    PIXEL_WORK_MS,
  );

  /**
   * The one compare that reaches outside the data directory, pinned as read-only.
   *
   * `CANONICAL_LABEL` resolves into the CHECKOUT — `shotsDir` says why it is the
   * single exception — so it is the only path where a write could land on the
   * corpus CI compares against. The case above covers a compare between two
   * data-directory sets, which never had a route there.
   *
   * This guard used to be carried by the compare-and-accept case, whose accept
   * half was the dangerous one: `promote` took a `--data-dir` and would have
   * rewritten `packages/visual-diff/__baselines__` if it ever defaulted. That
   * subcommand is gone with the console's accept tab, and this is what is left
   * worth guarding — the read that still happens.
   */
  it(
    'reads the committed corpus for a compare without writing a byte of it',
    async () => {
      const dir = makeDataDir();
      seedSet(dir, 'candidate-set', fixtureShots('candidate'));
      const before = committedTrees();
      const artifactsBefore = artifactTree();

      const outcome = await compareSets(
        dir,
        { mode: 'compare', baseline: CANONICAL_LABEL, candidate: 'candidate-set' },
        silent,
      );

      // Non-vacuous: the compare has to have actually read the corpus and written
      // its report, or "nothing changed" would hold for a run that did nothing.
      expect(outcome.reportId).toBe(`${CANONICAL_LABEL}__candidate-set`);
      expect(committedTrees()).toBe(before);
      expect(artifactTree()).toBe(artifactsBefore);
    },
    PIXEL_WORK_MS,
  );

  it('refuses a set label that climbs out of the data directory', async () => {
    const dir = makeDataDir();

    const escape = compareSets(
      dir,
      { mode: 'compare', baseline: '../../etc', candidate: 'set-b' },
      silent,
    );

    await expect(escape).rejects.toThrow(/outside the data directory/);
  });
});
