import * as fs from 'node:fs';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { describe, expect, it } from 'vitest';
import { CANONICAL_LABEL } from '../lib/baselines';
import { SummarySchema } from '../lib/summary';
import { compareSets, runJob } from '../lib/runner';
import {
  artifactTree,
  committedTrees,
  fixtureShots,
  guardConfinement,
  makeDataDir,
  PIXEL_WORK_MS,
  seedSet,
  silent,
} from './runner-fixtures';

/**
 * The runner's compares that really run the pixel loop: every case here seeds
 * two sets whose shots differ, so `compareSets` (or `runJob`) decodes them and
 * runs pixelmatch over a changed variant. They run in the `pixel` vitest project,
 * without coverage (`vitest.config.mts`).
 *
 * Why a file of their own: v8 block coverage instruments the whole worker, so the
 * loop in the differ pays for it even though the differ is not in coverage's
 * `include`. Measured in pension-imss's console on 14 Nov 2026, one such case
 * took 1.1–1.6 s alone without coverage, 9.4–15.5 s with it, and 20–28 s in a
 * cold `turbo run test`, past the preset's 20 s floor whenever the test cache was
 * cold. Here, under coverage, each took about 3.4 s alone on an idle machine.
 *
 * A compare of two IDENTICAL sets never reaches the loop (the differ answers
 * byte-identical shots before decoding them) and takes milliseconds under
 * coverage. Those cases stay in `runner.test.ts`, so `lib/runner.ts` stays
 * measured: this file writes no coverage map. So do the two pixel compares that
 * alone reach a branch of `lib/runner.ts` (the host-stamp and ignored-file
 * cases): moved here, they raised that file's CRAP scores.
 *
 * The confinement guard runs around this file as it does around
 * `runner.test.ts` (`runner-fixtures.ts`).
 */

guardConfinement();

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
});
