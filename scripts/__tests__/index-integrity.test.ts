import { afterEach, describe, expect, it } from 'vitest';

import { type CopiedScript, commitAll, copiedScript } from './copied-script';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as integrity from '../index-integrity.mjs';

const { indexProblems, statedBaselines, statedVersion } = integrity;

const indexOf = (stamp: string, ...claims: number[]) =>
  [
    '# Project Index',
    stamp,
    '',
    ...claims.map((count) => `- ${count} committed baselines`),
  ].join('\n');

describe('statedVersion', () => {
  it('reads the version and the line the stamp sits on', () => {
    // Arrange
    const index = indexOf('Version 1.10.2 · generated 2026-11-25');

    // Act
    const stamp = statedVersion(index);

    // Assert
    expect(stamp).toEqual({ version: '1.10.2', line: 2 });
  });

  it('finds no stamp without its generated date', () => {
    // Arrange
    const index = indexOf('Version 1.10.2');

    // Act
    const stamp = statedVersion(index);

    // Assert
    expect(stamp).toBeNull();
  });
});

describe('statedBaselines', () => {
  it('reads every claim with its line', () => {
    // Arrange
    const index = indexOf('Version 1.10.2 · generated 2026-11-25', 374, 372);

    // Act
    const claims = statedBaselines(index);

    // Assert
    expect(claims).toEqual([
      { count: 374, line: 4 },
      { count: 372, line: 5 },
    ]);
  });
});

describe('indexProblems', () => {
  const STAMP = 'Version 1.10.2 · generated 2026-11-25';

  it('finds none when the stamp and every claim agree', () => {
    // Arrange
    const index = indexOf(STAMP, 374, 374);

    // Act
    const problems = indexProblems(index, '1.10.2', 374);

    // Assert
    expect(problems).toEqual([]);
  });

  it('says the manifest has no version for the stamp to agree with', () => {
    // Arrange
    const index = indexOf(STAMP, 374);

    // Act
    const problems = indexProblems(index, undefined, 374);

    // Assert
    expect(problems).toEqual([
      'package.json has no `version`, so the stamp has nothing to agree with',
    ]);
  });

  it('says the index carries no stamp', () => {
    // Arrange
    const index = indexOf('Version 1.10.2', 374);

    // Act
    const problems = indexProblems(index, '1.10.2', 374);

    // Assert
    expect(problems).toEqual([
      'PROJECT_INDEX.md — no `Version X.Y.Z · generated YYYY-MM-DD` stamp found',
    ]);
  });

  it('names the stamp’s line and both versions, and points at RELEASING.md', () => {
    // Arrange
    const index = indexOf('Version 1.10.1 · generated 2026-11-20', 374);

    // Act
    const problems = indexProblems(index, '1.10.2', 374);

    // Assert
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(
      /^PROJECT_INDEX\.md:2 — stamped 1\.10\.1, package\.json says 1\.10\.2\.\n/,
    );
    expect(problems[0]).toContain('RELEASING.md step 4 lists the commands.');
  });

  it('says the index claims no baseline count', () => {
    // Arrange
    const index = indexOf(STAMP);

    // Act
    const problems = indexProblems(index, '1.10.2', 374);

    // Assert
    expect(problems).toEqual([
      'PROJECT_INDEX.md — no `N committed baselines` claim found',
    ]);
  });

  it('names each claim that disagrees with git, and only those', () => {
    // Arrange
    const index = indexOf(STAMP, 374, 372);

    // Act
    const problems = indexProblems(index, '1.10.2', 374);

    // Assert
    expect(problems).toEqual([
      'PROJECT_INDEX.md:5 — claims 372 committed baselines, git tracks 374',
    ]);
  });

  it('reports a stale stamp and a stale count together', () => {
    // Arrange
    const index = indexOf('Version 1.10.1 · generated 2026-11-20', 372);

    // Act
    const problems = indexProblems(index, '1.10.2', 374);

    // Assert
    expect(problems).toHaveLength(2);
  });
});

/**
 * The command around the rule: the manifest and the index are read from the root,
 * the count from git, so each case is a scratch repository holding a copy of the
 * script.
 */
describe('index-integrity command', () => {
  const SCRIPT = 'scripts/index-integrity.mjs';
  const BASELINES = 'packages/visual-diff/__baselines__';
  let copy: CopiedScript | undefined;

  afterEach(() => {
    copy?.remove();
    copy = undefined;
  });

  /** A tree at 1.2.3 with two baselines, and an index stating `stamp` and `count`. */
  function tree(stamp: string, count: number): CopiedScript {
    const made = copiedScript('index-integrity-', [SCRIPT]);
    made.put('package.json', JSON.stringify({ version: '1.2.3' }));
    made.put(
      'PROJECT_INDEX.md',
      indexOf(`Version ${stamp} · generated 2026-12-28`, count),
    );
    made.put(`${BASELINES}/atoms/a.png`, 'png');
    made.put(`${BASELINES}/atoms/b.png`, 'png');
    return made;
  }

  it('exits 0 when the stamp and the count agree with the tree', () => {
    // Arrange
    copy = tree('1.2.3', 2);
    commitAll(copy);

    // Act
    const run = copy.run(SCRIPT);

    // Assert
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('stamped 1.2.3, 2 committed baselines');
  });

  it('exits 1 on a stale stamp, printing its line', () => {
    // Arrange
    copy = tree('1.2.2', 2);
    commitAll(copy);

    // Act
    const run = copy.run(SCRIPT);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      'PROJECT_INDEX.md:2 — stamped 1.2.2, package.json says 1.2.3.',
    );
  });

  it('exits 1 on a wrong count, printing its line', () => {
    // Arrange
    copy = tree('1.2.3', 3);
    commitAll(copy);

    // Act
    const run = copy.run(SCRIPT);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      'PROJECT_INDEX.md:4 — claims 3 committed baselines, git tracks 2',
    );
  });

  it('counts what git tracks, so an untracked PNG changes nothing', () => {
    // Arrange
    copy = tree('1.2.3', 2);
    commitAll(copy);
    copy.put(`${BASELINES}/atoms/c.png`, 'png');

    // Act
    const run = copy.run(SCRIPT);

    // Assert
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('2 committed baselines');
  });

  it('fails outside a git repository, saying it reads the git index', () => {
    // Arrange
    copy = tree('1.2.3', 2);

    // Act
    const run = copy.run(SCRIPT);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      'this check reads the git index, so it needs a repository and a git binary',
    );
  });
});
