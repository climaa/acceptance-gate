import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `--at` verifies a commit in a throwaway worktree, and that worktree is only
 * worth verifying in once it is installed (trucutru #211). These cases pin the
 * steps without paying for a real checkout or install: `execSync` is replaced,
 * so they read what would have been run, where, and what was cleaned up.
 */
const { execSync } = vi.hoisted(() => ({
  execSync:
    vi.fn<
      (command: string, options: { cwd: string; env: NodeJS.ProcessEnv }) => string
    >(),
}));

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();

  return { ...actual, execSync };
});

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
const { worktreeAt, worktreeSteps } = await import('../gate/worktree.mjs');

const REPO_ROOT = resolve(__dirname, '../..');

const SHA = '0123456789abcdef0123456789abcdef01234567';

/** Each `execSync` call as its command and cwd, in order. */
const calls = () =>
  execSync.mock.calls.map(([command, options]) => ({
    command,
    cwd: resolve(options.cwd),
  }));

/** The worktree root the first call checked out: `git worktree add --detach <root> <sha>`. */
const checkedOutRoot = () => {
  const root = calls()[0]?.command.split(' ')[4];
  if (root === undefined) throw new Error('no checkout was run');
  return root;
};

describe('worktreeSteps', () => {
  it('checks the sha out detached, from the repository root', () => {
    // Arrange
    const root = '/tmp/acceptance-gate-gate-x';

    // Act
    const { checkout } = worktreeSteps(root, SHA);

    // Assert
    expect(checkout.command).toBe(`git worktree add --detach ${root} ${SHA}`);
    expect(resolve(checkout.cwd)).toBe(REPO_ROOT);
  });

  it('installs inside the worktree, never in the real checkout', () => {
    // Arrange
    const root = '/tmp/acceptance-gate-gate-x';

    // Act
    const { install } = worktreeSteps(root, SHA);

    // Assert
    expect(install.cwd).toBe(root);
    expect(resolve(install.cwd)).not.toBe(REPO_ROOT);
  });

  it('installs from the worktree lockfile as it stands', () => {
    // Arrange
    const root = '/tmp/acceptance-gate-gate-x';

    // Act
    const { install } = worktreeSteps(root, SHA);

    // Assert
    expect(install.command).toBe('pnpm install --frozen-lockfile');
  });
});

describe('worktreeAt', () => {
  beforeEach(() => {
    execSync.mockReset();
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('checks out, then installs in the new worktree', () => {
    // Arrange
    execSync.mockReturnValue('');

    // Act
    const { root, dispose } = worktreeAt(SHA);

    // Assert
    expect(calls()).toEqual([
      { command: `git worktree add --detach ${root} ${SHA}`, cwd: REPO_ROOT },
      { command: 'pnpm install --frozen-lockfile', cwd: resolve(root) },
    ]);
    dispose();
  });

  it('announces the install with the short sha', () => {
    // Arrange
    execSync.mockReturnValue('');

    // Act
    const { dispose } = worktreeAt(SHA);

    // Assert
    expect(process.stdout.write).toHaveBeenCalledWith(
      '\n→ dependencies, as 0123456 locks them\n',
    );
    dispose();
  });

  it('hands its children no ambient git', () => {
    // Arrange
    execSync.mockReturnValue('');
    vi.stubEnv('GIT_DIR', '/somewhere/else/.git');

    // Act
    const { dispose } = worktreeAt(SHA);

    // Assert
    for (const [, options] of execSync.mock.calls) {
      expect(options.env.GIT_DIR).toBeUndefined();
    }
    dispose();
  });

  it('dispose removes the worktree and its directory', () => {
    // Arrange
    execSync.mockReturnValue('');
    const { root, dispose } = worktreeAt(SHA);
    execSync.mockClear();

    // Act
    dispose();

    // Assert
    expect(calls()).toEqual([
      { command: `git worktree remove --force ${root}`, cwd: REPO_ROOT },
    ]);
    expect(existsSync(root)).toBe(false);
  });

  it('a failing install disposes of the worktree and rethrows', () => {
    // Arrange
    const failure = new Error('ERR_PNPM_OUTDATED_LOCKFILE');
    execSync.mockImplementation((command: string) => {
      if (command.startsWith('pnpm install')) throw failure;
      return '';
    });

    // Act
    const act = () => worktreeAt(SHA);

    // Assert
    expect(act).toThrow(failure);
    const root = checkedOutRoot();
    expect(calls()[2]).toEqual({
      command: `git worktree remove --force ${root}`,
      cwd: REPO_ROOT,
    });
    expect(existsSync(root)).toBe(false);
  });

  it('a failing checkout leaves nothing to dispose and rethrows', () => {
    // Arrange
    const failure = new Error('fatal: invalid reference');
    execSync.mockImplementation(() => {
      throw failure;
    });

    // Act
    const act = () => worktreeAt(SHA);

    // Assert
    expect(act).toThrow(failure);
    expect(calls()).toHaveLength(1);
    // Known limit: the mkdtemp directory outlives a failed checkout; the
    // test removes it so the suite leaves nothing behind.
    const root = checkedOutRoot();
    expect(existsSync(root)).toBe(true);
    rmSync(root, { recursive: true, force: true });
  });
});
