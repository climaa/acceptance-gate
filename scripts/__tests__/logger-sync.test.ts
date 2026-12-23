import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  checkChild,
  drifted,
  exitCode,
  loggerSources,
  withoutScope,
  // @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
} from '../logger-sync.mjs';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'logger-sync-'));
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

/** A repository whose `origin` is itself, with one logger source committed on `main`. */
function repository(name: string, scope: string, source: string): string {
  const repo = join(dir, name);
  mkdirSync(join(repo, 'packages/logger/src'), { recursive: true });
  writeFileSync(
    join(repo, 'packages/logger/package.json'),
    JSON.stringify({ name: `${scope}/logger` }),
  );
  writeFileSync(join(repo, 'packages/logger/src/index.ts'), source);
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

describe('drifted', () => {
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
    const parent = loggerSources(repository('parent', '@gate', '// @gate/logger\n'));
    const child = repository('child', '@torn', '// @torn/logger\n');

    // Act
    const result = checkChild(parent, child);

    // Assert
    expect(result).toEqual({ state: 'in sync', detail: '' });
  });

  it('names the file that drifted', () => {
    // Arrange
    const parent = loggerSources(repository('parent', '@gate', 'new\n'));
    const child = repository('child', '@torn', 'old\n');

    // Act
    const result = checkChild(parent, child);

    // Assert
    expect(result).toEqual({ state: 'drifted', detail: 'index.ts' });
  });

  it('reads origin/main, not what is uncommitted in the checkout', () => {
    // Arrange
    const parent = loggerSources(repository('parent', '@gate', 'same\n'));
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
