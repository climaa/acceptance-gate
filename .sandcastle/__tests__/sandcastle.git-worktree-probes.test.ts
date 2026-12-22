import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  branchHasCommitsAhead,
  findWorktreeForBranch,
  listSandcastleBranches,
  localBranchTip,
  probeBranchCommitsAhead,
  remoteBranchTip,
  worktreeReapBlockerFor,
} from '../sandcastle-git.mts';
import { disableAutoGc, removeScratch } from './scratch-remote';

/**
 * The git lookups that read the process's own checkout, against a scratch
 * repository and a bare remote — no mocks. They take no `cwd`, so each case
 * runs with the process moved into the scratch checkout.
 *
 * `worktreeReapBlockerFor` is what stands between `git worktree remove --force`
 * and somebody's uncommitted work: its rules are pure and tested in
 * sandcastle.worktree-reaper-safety.test.ts, and here they are asked through the
 * git commands that feed them.
 */

const BRANCH = 'sandcastle/issue-7-the-thing';

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], {
    stdio: 'pipe',
    encoding: 'utf8',
  }).trim();
}

function commitFile(dir: string, file: string, contents: string): string {
  fs.writeFileSync(path.join(dir, file), contents);
  git(dir, ['add', file]);
  git(dir, ['commit', '-q', '-m', file]);
  return git(dir, ['rev-parse', 'HEAD']);
}

describe('git lookups on the host checkout', () => {
  const startedIn = process.cwd();
  let root: string;
  let dir: string;
  let remote: string;

  beforeEach(() => {
    // Resolved: git reports real paths, and macOS's temp directory is a symlink.
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-git-probes-')),
    );
    dir = path.join(root, 'checkout');
    remote = path.join(root, 'remote.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    disableAutoGc(remote);
    execFileSync('git', ['init', '-q', '-b', 'main', dir]);
    git(dir, ['config', 'user.email', 'test@example.com']);
    git(dir, ['config', 'user.name', 'Sandcastle Test']);
    commitFile(dir, 'README.md', 'one\n');
    git(dir, ['remote', 'add', 'origin', remote]);
    git(dir, ['push', '-q', 'origin', 'main']);
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(startedIn);
    removeScratch(root);
  });

  function outsideAnyRepository(): void {
    const plain = path.join(root, 'plain');
    fs.mkdirSync(plain);
    process.chdir(plain);
  }

  function addWorktree(...segments: string[]): string {
    const worktree = path.join(dir, ...segments);
    git(dir, ['worktree', 'add', '-q', '-b', BRANCH, worktree]);
    return worktree;
  }

  const addSandboxWorktree = () => addWorktree('.sandcastle', 'worktrees', 'issue-7');

  describe('probeBranchCommitsAhead', () => {
    it('is true for a branch holding a commit origin/main lacks', () => {
      // Arrange
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      commitFile(dir, 'feature.txt', 'x\n');

      // Act
      const probe = probeBranchCommitsAhead(BRANCH);

      // Assert
      expect(probe).toEqual({ kind: 'ok', value: true });
    });

    it('is false for a branch that only fell behind origin/main', () => {
      // Arrange
      git(dir, ['branch', BRANCH]);
      commitFile(dir, 'other.txt', 'y\n');
      git(dir, ['push', '-q', 'origin', 'main']);

      // Act
      const probe = probeBranchCommitsAhead(BRANCH);

      // Assert
      expect(probe).toEqual({ kind: 'ok', value: false });
    });

    it('reports a branch that does not exist as absent', () => {
      // Act
      const probe = probeBranchCommitsAhead(BRANCH);

      // Assert
      expect(probe).toEqual({ kind: 'absent' });
    });

    it('reports a git that could not answer as an error, with what it said', () => {
      // Arrange
      outsideAnyRepository();

      // Act
      const probe = probeBranchCommitsAhead(BRANCH);

      // Assert
      expect(probe).toEqual({
        kind: 'error',
        stderr: expect.stringContaining('not a git repository'),
      });
    });
  });

  describe('branchHasCommitsAhead', () => {
    it('is true for a branch holding a commit origin/main lacks', () => {
      // Arrange
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      commitFile(dir, 'feature.txt', 'x\n');

      // Act & Assert
      expect(branchHasCommitsAhead(BRANCH)).toBe(true);
    });

    it('is false for a branch level with origin/main', () => {
      // Arrange
      git(dir, ['branch', BRANCH]);

      // Act & Assert
      expect(branchHasCommitsAhead(BRANCH)).toBe(false);
    });

    it('is false when the branch does not exist', () => {
      // Act & Assert
      expect(branchHasCommitsAhead(BRANCH)).toBe(false);
    });
  });

  describe('listSandcastleBranches', () => {
    it('lists the sandcastle branches by short name and no others', () => {
      // Arrange
      git(dir, ['branch', BRANCH]);
      git(dir, ['branch', 'sandcastle/issue-8-another']);
      git(dir, ['branch', 'feature/mine']);

      // Act
      const branches = listSandcastleBranches();

      // Assert
      expect(branches).toEqual([BRANCH, 'sandcastle/issue-8-another']);
    });

    it('is empty when git cannot answer', () => {
      // Arrange
      outsideAnyRepository();

      // Act & Assert
      expect(listSandcastleBranches()).toEqual([]);
    });
  });

  describe('branch tips', () => {
    it('reads the local and the remote tip of a branch apart', () => {
      // Arrange — one commit pushed, a second one only local.
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      const pushed = commitFile(dir, 'feature.txt', 'x\n');
      git(dir, ['push', '-q', 'origin', BRANCH]);
      const unpushed = commitFile(dir, 'feature.txt', 'y\n');

      // Act
      const tips = { local: localBranchTip(BRANCH), remote: remoteBranchTip(BRANCH) };

      // Assert
      expect(tips).toEqual({ local: unpushed, remote: pushed });
    });

    it('asks origin itself, not the tracking ref a deleted branch leaves behind', () => {
      // Arrange
      git(dir, ['checkout', '-q', '-b', BRANCH]);
      commitFile(dir, 'feature.txt', 'x\n');
      git(dir, ['push', '-q', 'origin', BRANCH]);
      git(remote, ['branch', '-q', '-D', BRANCH]);

      // Act
      const tip = remoteBranchTip(BRANCH);

      // Assert
      expect(tip).toBeNull();
      expect(git(dir, ['rev-parse', `refs/remotes/origin/${BRANCH}`])).not.toBe('');
    });

    it('is null on both sides for a branch nobody has', () => {
      // Act
      const tips = { local: localBranchTip(BRANCH), remote: remoteBranchTip(BRANCH) };

      // Assert
      expect(tips).toEqual({ local: null, remote: null });
    });

    it('has no remote tip when origin cannot be reached', () => {
      // Arrange
      git(dir, ['remote', 'set-url', 'origin', path.join(root, 'gone.git')]);

      // Act & Assert
      expect(remoteBranchTip('main')).toBeNull();
    });
  });

  describe('findWorktreeForBranch', () => {
    it('finds the worktree that has the branch checked out', () => {
      // Arrange
      const worktree = addSandboxWorktree();

      // Act & Assert
      expect(findWorktreeForBranch(BRANCH)).toBe(worktree);
    });

    it('is null for a branch no worktree holds', () => {
      // Arrange
      git(dir, ['branch', BRANCH]);

      // Act & Assert
      expect(findWorktreeForBranch(BRANCH)).toBeNull();
    });

    it('is null when git cannot answer', () => {
      // Arrange
      outsideAnyRepository();

      // Act & Assert
      expect(findWorktreeForBranch(BRANCH)).toBeNull();
    });
  });

  describe('worktreeReapBlockerFor', () => {
    it('lets a clean sandbox worktree go', () => {
      // Arrange
      const worktree = addSandboxWorktree();

      // Act & Assert
      expect(worktreeReapBlockerFor(worktree)).toBeNull();
    });

    it('keeps a sandbox worktree with an edited tracked file', () => {
      // Arrange
      const worktree = addSandboxWorktree();
      fs.writeFileSync(path.join(worktree, 'README.md'), 'edited\n');

      // Act & Assert
      expect(worktreeReapBlockerFor(worktree)).toMatch(/uncommitted changes/);
    });

    it('keeps a sandbox worktree whose only work is a file git does not track yet', () => {
      // Arrange
      const worktree = addSandboxWorktree();
      fs.writeFileSync(path.join(worktree, 'new.txt'), 'new\n');

      // Act & Assert
      expect(worktreeReapBlockerFor(worktree)).toMatch(/uncommitted changes/);
    });

    it('keeps a sandbox worktree it cannot inspect rather than calling it clean', () => {
      // Arrange — registered, its directory gone.
      const worktree = addSandboxWorktree();
      fs.rmSync(worktree, { recursive: true });

      // Act & Assert
      expect(worktreeReapBlockerFor(worktree)).toMatch(/could not be inspected/);
    });

    it('keeps a clean worktree that is not one of the sandboxes', () => {
      // Arrange
      const worktree = addWorktree('..', 'mine');

      // Act & Assert
      expect(worktreeReapBlockerFor(worktree)).toMatch(/outside/);
    });

    it('never offers the primary checkout, even asked from inside a sandbox', () => {
      // Arrange
      process.chdir(addSandboxWorktree());

      // Act & Assert
      expect(worktreeReapBlockerFor(dir)).toMatch(/PRIMARY/);
    });

    it('refuses to guess when the primary checkout cannot be resolved', () => {
      // Arrange
      const worktree = addSandboxWorktree();
      outsideAnyRepository();

      // Act & Assert
      expect(worktreeReapBlockerFor(worktree)).toMatch(/could not be resolved/);
    });
  });
});
