import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterAll, beforeAll, expect } from 'vitest';

/**
 * What `runner.test.ts` and `runner.pixel.test.ts` share: the data directory a
 * case writes into, the committed fixture's shots and how a set is seeded from
 * them, the budget for a case that compares pixels, and the confinement guard.
 *
 * The two files are one suite split in two (see `vitest.config.mts` for why), so
 * they read one copy of each helper: a seeding or a guard that drifted between
 * them would be a difference nobody chose.
 *
 * The confinement guard runs around each file that calls
 * {@link guardConfinement}: `packages/visual-diff`'s committed corpus and this
 * app's committed fixtures are digested before the file's first test and after
 * its last, and a single byte of difference fails the file. That corpus is what
 * the gate exists to protect, and one escaped write would corrupt it silently.
 */

/** The checkout this app sits in: the repository the console serves by default. */
export const REPO_ROOT = path.resolve(process.cwd(), '..', '..');
const VISUAL_DIFF = path.join(REPO_ROOT, 'packages', 'visual-diff');
const REAL_BASELINES = path.join(VISUAL_DIFF, '__baselines__');
/** The differ's per-run output tree. This app must never be why one appears —
 *  nor why an existing one changes, which is the half a bare existence check
 *  could not see. */
const REAL_ARTIFACTS = path.join(VISUAL_DIFF, '.visual-diff');
const COMMITTED_FIXTURES = path.join(process.cwd(), 'fixtures');
const FIXTURE_REPORT = 'main-2026-08-17__main-2026-08-13';
const FIXTURE_SHOTS = path.join(COMMITTED_FIXTURES, 'reports', FIXTURE_REPORT, 'shots');

/** Every temporary directory a case made, removed after the file's last test.
 *  A case that makes one of its own (not a data directory) pushes it here. */
export const temporaryDirs: string[] = [];
export const silent = () => {};

/**
 * The budget for a case that really compares pixels.
 *
 * Vitest's default is 5s, which is not a figure anyone here chose — and the
 * cases that compare pixels spend 1.8–2.6s of it decoding the committed fixture
 * shots and running pixelmatch over them, on an idle machine. That leaves no headroom, so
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
 *
 * Those cases now run in the `pixel` project, without coverage, so the budget
 * they need there is far below this (see `vitest.config.mts`). It stays as
 * measured: a hand-run `vitest run` with coverage on still runs them.
 */
export const PIXEL_WORK_MS = 60_000;

export function makeDataDir(): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-runner-')));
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
export function fixtureShots(
  kind: 'baseline' | 'candidate' | 'diff',
): Map<string, Buffer> {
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
export function seedSet(
  dataDir: string,
  label: string,
  shots: ReadonlyMap<string, Buffer>,
) {
  const dir = path.join(dataDir, 'sets', label);
  fs.mkdirSync(dir, { recursive: true });

  for (const [key, bytes] of shots) fs.writeFileSync(path.join(dir, `${key}.png`), bytes);
}

/** The two committed trees this app must never write into, as one digest. */
export const committedTrees = () =>
  `${digest(REAL_BASELINES)}:${digest(COMMITTED_FIXTURES)}`;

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
export function artifactTree(): string {
  return fs.existsSync(REAL_ARTIFACTS) ? digest(REAL_ARTIFACTS) : ABSENT;
}

/**
 * The confinement guard, registered around the calling file: digests before its
 * first test, digests again after its last, and fails on any byte that moved.
 * It also removes every data directory {@link makeDataDir} handed out.
 */
export function guardConfinement(): void {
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
   * What the argument rests on is one line of `runner.test.ts`: the suite fakes
   * `spawn`, and `runner.pixel.test.ts` never reaches it, so the real differ
   * never runs and nothing outside this app's own code can write there. Spawn it
   * for real and the reasoning lapses — `test` would then want `cache: false`,
   * because a writer that only sometimes fires can be locked into a green.
   * `turbo.json` is strict JSON and takes no comments, which is why this one
   * lives here.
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
}
