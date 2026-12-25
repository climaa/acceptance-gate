import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CORE_FOLDERS, CORE_PACKAGES } from '../../apps/census/lib/core-packages.ts';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { checkChild, exitCode } from '../core-sync.mjs';
import {
  FOLDERS,
  PACKAGES,
  coreSources,
  drifted,
  withoutScope,
  // @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
} from '../gate/core-files.mjs';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'core-sync-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'gc.auto=0', ...args],
    { cwd, stdio: 'ignore' },
  );

/**
 * A repository whose `origin` is itself, with one logger source committed on `main`
 * and whatever else `files` names.
 */
function repository(
  name: string,
  scope: string,
  source: string,
  files: Record<string, string> = {},
): string {
  const repo = join(dir, name);
  mkdirSync(join(repo, 'packages/logger/src'), { recursive: true });
  writeFileSync(
    join(repo, 'packages/logger/package.json'),
    JSON.stringify({ name: `${scope}/logger` }),
  );
  writeFileSync(join(repo, 'packages/logger/src/index.ts'), source);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  }
  git(repo, 'init', '--quiet', '--initial-branch=main');
  git(repo, 'remote', 'add', 'origin', repo);
  git(repo, 'add', '.');
  git(repo, 'commit', '--quiet', '--no-verify', '-m', 'seed');
  return repo;
}

describe('withoutScope', () => {
  it('takes the scope out of every name and leaves other packages alone', () => {
    // Arrange
    const text = '@torn/logger, @torn/ui, @sentry/node';

    // Act
    const bare = withoutScope(text, '@torn');

    // Assert
    expect(bare).toBe('@/logger, @/ui, @sentry/node');
  });
});

describe('PACKAGES', () => {
  it('is every package census calls core', () => {
    // Arrange & Act
    const packages = [...PACKAGES].sort();

    // Assert
    expect(packages).toEqual([...CORE_PACKAGES].sort());
  });
});

describe('FOLDERS', () => {
  it('is every folder census locks', () => {
    // Arrange & Act
    const folders = [...FOLDERS].sort();

    // Assert
    expect(folders).toEqual([...CORE_FOLDERS].sort());
  });

  it('names folders this repository has', () => {
    // Arrange & Act
    const missing = FOLDERS.filter((folder: string) => !existsSync(folder));

    // Assert
    expect(missing).toEqual([]);
  });
});

describe('coreSources', () => {
  it('leaves out what each repository states for itself', () => {
    // Arrange
    const repo = repository('repo', '@gate', 'same\n', {
      'packages/tsconfig/base.json': '{}',
      'packages/tsconfig/package.json': '{}',
      'packages/logger/vitest.config.ts': 'own',
      'packages/visual-diff/src/project.mjs': 'own',
      'packages/visual-diff/src/__tests__/project.test.mjs': 'own',
      'packages/visual-diff/__baselines__/a.png': 'own',
      'packages/visual-diff/src/policy.mjs': 'shared',
      'packages/ui-extend/src/index.ts': 'own',
      'scripts/core-sync.mjs': 'the parent alone',
      'scripts/gate/core-lock.json': 'own',
      'scripts/gate/crap-frozen.json': 'own',
      'scripts/gate/project.mjs': 'own',
      'scripts/gate/run.mjs': 'shared',
      '.sandcastle/main.mts': 'shared',
      '.sandcastle/project.mts': 'own',
      '.claude/skills/pixel-perfect-session/PROJECT.md': 'own',
      '.claude/skills/pixel-perfect-session/SKILL.md': 'shared',
      '.claude/skills/another/SKILL.md': 'own',
      'tools/video.mjs': 'own',
    });

    // Act
    const files = [...coreSources(repo).keys()];

    // Assert
    expect(files).toEqual([
      '.claude/skills/pixel-perfect-session/SKILL.md',
      '.sandcastle/main.mts',
      'packages/logger/src/index.ts',
      'packages/tsconfig/base.json',
      'packages/visual-diff/src/policy.mjs',
      'scripts/gate/run.mjs',
    ]);
  });
});

describe('drifted', () => {
  it('passes over the manual kit in a child that has none of it', () => {
    // Arrange
    const parent = new Map([
      ['packages/logger/src/index.ts', '1'],
      ['packages/manual-kit/src/index.ts', '1'],
    ]);
    const child = new Map([['packages/logger/src/index.ts', '1']]);

    // Act
    const files = drifted(parent, child);

    // Assert
    expect(files).toEqual([]);
  });

  it('names a manual kit file missing from a child that has the rest', () => {
    // Arrange
    const parent = new Map([
      ['packages/manual-kit/src/a.ts', '1'],
      ['packages/manual-kit/src/b.ts', '1'],
    ]);
    const child = new Map([['packages/manual-kit/src/a.ts', '1']]);

    // Act
    const files = drifted(parent, child);

    // Assert
    expect(files).toEqual(['packages/manual-kit/src/b.ts']);
  });

  it('names a file that differs and one that either side lacks', () => {
    // Arrange
    const parent = new Map([
      ['a.ts', '1'],
      ['b.ts', '1'],
      ['only-parent.ts', '1'],
    ]);
    const child = new Map([
      ['a.ts', '1'],
      ['b.ts', '2'],
      ['only-child.ts', '1'],
    ]);

    // Act
    const files = drifted(parent, child);

    // Assert
    expect(files).toEqual(['b.ts', 'only-child.ts', 'only-parent.ts']);
  });
});

describe('checkChild', () => {
  it('is in sync when only the scope differs', () => {
    // Arrange
    const parent = coreSources(repository('parent', '@gate', '// @gate/logger\n'));
    const child = repository('child', '@torn', '// @torn/logger\n');

    // Act
    const result = checkChild(parent, child);

    // Assert
    expect(result).toEqual({ state: 'in sync', detail: '' });
  });

  it('names the files that drifted, by package or folder', () => {
    // Arrange
    const parent = coreSources(repository('parent', '@gate', 'new\n'));
    const child = repository('child', '@torn', 'old\n', { 'scripts/own.mjs': '1' });

    // Act
    const result = checkChild(parent, child);

    // Assert
    expect(result).toEqual({
      state: 'drifted',
      detail: 'packages/logger (1): src/index.ts\n  scripts (1): own.mjs',
    });
  });

  it('reads origin/main, not what is uncommitted in the checkout', () => {
    // Arrange
    const parent = coreSources(repository('parent', '@gate', 'same\n'));
    const child = repository('child', '@torn', 'same\n');
    writeFileSync(join(child, 'packages/logger/src/index.ts'), 'edited\n');

    // Act
    const result = checkChild(parent, child);

    // Assert
    expect(result.state).toBe('in sync');
  });

  it('says a missing checkout was not checked', () => {
    // Arrange
    const parent = new Map([['index.ts', 'same\n']]);

    // Act
    const result = checkChild(parent, join(dir, 'nowhere'));

    // Assert
    expect(result.state).toBe('not checked');
  });
});

describe('exitCode', () => {
  it.each([
    { states: ['in sync', 'in sync'], code: 0 },
    { states: ['in sync', 'not checked'], code: 2 },
    { states: ['not checked', 'drifted'], code: 1 },
  ])('is $code for $states', ({ states, code }) => {
    // Arrange & Act
    const result = exitCode(states);

    // Assert
    expect(result).toBe(code);
  });
});
