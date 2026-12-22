import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { branchConflictsWithBase, dropStaleTrackingRef } from '../sandcastle-git.mts';
import { disableAutoGc, removeScratch } from './scratch-remote';

/**
 * REAL behavioural tests against a scratch repository and a bare remote — no
 * mocks. Two git questions the stranded rescue asks (#923):
 *
 * - does a branch merge cleanly into origin/main (merge-tree probe), and
 * - why a branch deleted locally and on origin came back at its old commit:
 *   `git worktree add <path> <branch>` — what the sandcastle package runs —
 *   guesses the branch from a leftover `refs/remotes/origin/<branch>`.
 */

const BRANCH = 'sandcastle/issue-7-the-thing';

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe', encoding: 'utf8' });
}

function commitFile(
  dir: string,
  file: string,
  contents: string,
  message: string,
): string {
  fs.writeFileSync(path.join(dir, file), contents);
  git(dir, ['add', file]);
  git(dir, ['commit', '-q', '-m', message]);
  return git(dir, ['rev-parse', 'HEAD']).trim();
}

function scratchRepo(): { dir: string; remote: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-stale-'));
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-stale-remote-'));
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote], { stdio: 'pipe' });
  disableAutoGc(remote);
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Sandcastle Test']);
  commitFile(dir, 'CHANGELOG.md', 'one\n', 'init');
  git(dir, ['remote', 'add', 'origin', remote]);
  git(dir, ['push', '-q', 'origin', 'main']);
  return { dir, remote };
}

describe('stale branches, against a real repository', () => {
  let dir: string;
  let remote: string;

  beforeEach(() => {
    ({ dir, remote } = scratchRepo());
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    removeScratch(dir);
    removeScratch(remote);
  });

  describe('branchConflictsWithBase', () => {
    it('is false for a branch that merges cleanly although main moved on', () => {
      // Arrange
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      commitFile(dir, 'feature.txt', 'x\n', 'feature');
      git(dir, ['checkout', '-q', 'main']);
      commitFile(dir, 'other.txt', 'y\n', 'main moves');
      git(dir, ['push', '-q', 'origin', 'main']);

      // Act / Assert
      expect(branchConflictsWithBase(BRANCH, dir)).toBe(false);
    });

    it('is true for a branch that edits the line main has since changed', () => {
      // Arrange — the CHANGELOG shape the incident hit.
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      commitFile(dir, 'CHANGELOG.md', 'branch\n', 'feature');
      git(dir, ['checkout', '-q', 'main']);
      commitFile(dir, 'CHANGELOG.md', 'main\n', 'main moves');
      git(dir, ['push', '-q', 'origin', 'main']);

      // Act / Assert
      expect(branchConflictsWithBase(BRANCH, dir)).toBe(true);
    });

    it('is false when the probe cannot run at all (no such branch)', () => {
      // Act / Assert — a failure never strands work on its own.
      expect(branchConflictsWithBase('sandcastle/issue-8-missing', dir)).toBe(false);
    });
  });

  describe('dropStaleTrackingRef', () => {
    // The incident: the branch was pushed, then a human deleted it locally and
    // on origin. The run's `git fetch origin main` never prunes, so the
    // tracking ref survives at the old commit.
    function pushThenDeleteEverywhere(): string {
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      const old = commitFile(dir, 'feature.txt', 'old\n', 'old attempt');
      git(dir, ['push', '-q', 'origin', BRANCH]);
      git(dir, ['checkout', '-q', 'main']);
      git(dir, ['branch', '-q', '-D', BRANCH]);
      execFileSync('git', ['-C', remote, 'branch', '-q', '-D', BRANCH], {
        stdio: 'pipe',
      });
      git(dir, ['fetch', '-q', 'origin', 'main']);
      return old;
    }

    it('reproduces the resurrection: worktree add guesses the old commit back', () => {
      // Arrange
      const old = pushThenDeleteEverywhere();
      const wt = path.join(dir, '.wt-before');

      // Act — what @ai-hero/sandcastle runs for an explicit branch.
      git(dir, ['worktree', 'add', '-q', wt, BRANCH]);

      // Assert
      expect(git(dir, ['rev-parse', BRANCH]).trim()).toBe(old);
    });

    it('drops the tracking ref, so worktree add has nothing to guess from', () => {
      // Arrange
      pushThenDeleteEverywhere();

      // Act
      const dropped = dropStaleTrackingRef(BRANCH, dir);

      // Assert
      expect(dropped).toBe(true);
      expect(() =>
        git(dir, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${BRANCH}`]),
      ).toThrow();
      expect(() =>
        git(dir, ['worktree', 'add', '-q', path.join(dir, '.wt'), BRANCH]),
      ).toThrow(/invalid reference/);
    });

    it('keeps the tracking ref while origin still has the branch', () => {
      // Arrange — deleted locally only: the work is still on origin.
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      commitFile(dir, 'feature.txt', 'kept\n', 'kept');
      git(dir, ['push', '-q', 'origin', BRANCH]);
      git(dir, ['checkout', '-q', 'main']);
      git(dir, ['branch', '-q', '-D', BRANCH]);

      // Act / Assert
      expect(dropStaleTrackingRef(BRANCH, dir)).toBe(false);
      expect(git(dir, ['rev-parse', `refs/remotes/origin/${BRANCH}`]).trim()).not.toBe(
        '',
      );
    });

    it('leaves everything alone while the local branch exists', () => {
      // Arrange
      pushThenDeleteEverywhere();
      git(dir, ['branch', BRANCH, 'main']);

      // Act / Assert
      expect(dropStaleTrackingRef(BRANCH, dir)).toBe(false);
      expect(git(dir, ['rev-parse', `refs/remotes/origin/${BRANCH}`]).trim()).not.toBe(
        '',
      );
    });

    it('is a no-op for a branch nobody has seen', () => {
      // Act / Assert
      expect(dropStaleTrackingRef(BRANCH, dir)).toBe(false);
    });
  });
});
