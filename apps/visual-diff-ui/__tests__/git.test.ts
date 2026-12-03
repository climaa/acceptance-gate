import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { currentBranch, describeCheckout, labelBranch, repoRoot } from '../lib/git';

/**
 * Which checkout the console is running inside, and what git says about it.
 *
 * Both answers are provenance a capture set records, so both are held here
 * rather than inside the runner's suite: this is the only file in the app that
 * depends on there being a real repository around it, and on `git` being on
 * PATH.
 */

const REPO_ROOT = path.resolve(process.cwd(), '..', '..');

/**
 * Refresh the index before any 2 s-bounded call, outside that bound.
 *
 * The pre-push gate runs this suite in a fresh clone, where the first
 * `git status --porcelain` stats every tracked file to refresh the index. Under
 * the gate's own `test` load that has taken longer than `lib/git.ts`'s 2 s
 * timeout, so the call was killed, `describeCheckout` answered null, and a
 * correct tree failed the push. The production bound stays right for a request
 * path; the cold index is this suite's to warm. Exit status is ignored: `-q`
 * only quiets what a dirty tree reports, and dirty is a valid answer here.
 */
beforeAll(() => {
  spawnSync('git', ['update-index', '-q', '--refresh'], {
    cwd: REPO_ROOT,
    stdio: 'ignore',
  });
}, 120_000);

const temporaryDirs: string[] = [];

function outsideAnyCheckout(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-git-'));
  temporaryDirs.push(dir);

  return dir;
}

afterAll(() => {
  for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('repoRoot', () => {
  // The value `runCheck` hands the differ as `rootDir`: get it wrong and `check`
  // reports a missing Storybook build for a build that is right there.
  it('finds the checkout from inside a workspace', () => {
    expect(repoRoot(process.cwd())).toBe(REPO_ROOT);
  });

  it('finds it from a directory nested well below one', () => {
    expect(repoRoot(path.join(process.cwd(), 'lib'))).toBe(REPO_ROOT);
  });

  // Null rather than the filesystem root. A console started from outside a
  // checkout has nothing to capture, and `runCheck` says so instead of pointing
  // the differ at `/`.
  it('answers with nothing outside every checkout', () => {
    expect(repoRoot(outsideAnyCheckout())).toBeNull();
  });

  /**
   * The walk is an `existsSync` per level of the path, and the dashboard reaches
   * it on every render through `readCanonicalSet`, so the answer for the working
   * directory is memoised.
   *
   * What is asserted here is that the memo is KEYED — the cheap version of it
   * was set once and would go on answering with the checkout of a directory
   * nobody is in any more. There is no way to observe the saved `existsSync`
   * calls directly: this suite mocks nothing, and an ESM namespace cannot be
   * spied on anyway. Moving the process is the observable consequence.
   */
  it('re-walks when the working directory moves', () => {
    const original = process.cwd();
    const outside = outsideAnyCheckout();

    try {
      expect(repoRoot()).toBe(REPO_ROOT);

      process.chdir(outside);
      expect(repoRoot()).toBeNull();

      process.chdir(original);
      expect(repoRoot()).toBe(REPO_ROOT);
    } finally {
      process.chdir(original);
    }
  });

  // The memo is deliberately only for the default. An explicit `from` is a
  // caller probing a directory it may still be building — the case below writes
  // its marker after asking once — and a cached answer there would report a
  // checkout that did not exist yet.
  it('does not memoise a directory it was handed', () => {
    const dir = outsideAnyCheckout();
    expect(repoRoot(dir)).toBeNull();

    fs.writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages: []\n');

    expect(repoRoot(dir)).toBe(path.resolve(dir));
  });
});

describe('describeCheckout', () => {
  it('reads the commit this suite is running at', () => {
    const checkout = describeCheckout(REPO_ROOT);

    expect(checkout?.sha).toMatch(/^[0-9a-f]{40}$/);
    expect(checkout?.branch).not.toBe('');
    expect(typeof checkout?.dirty).toBe('boolean');
  });

  // A guess here would be a provenance claim about a set nobody could
  // reproduce, so the set records "unknown" instead — see lib/runner.ts.
  it('answers with nothing where there is no repository', () => {
    expect(describeCheckout(outsideAnyCheckout())).toBeNull();
  });
});

// Inventory C7: the label route asks for the branch alone, so it never waits on
// `status --porcelain`, the call that walks a served worktree's whole tree.
describe('currentBranch', () => {
  it('names the branch describeCheckout names', () => {
    // Act
    const branch = currentBranch(REPO_ROOT);

    // Assert
    expect(branch).toBe(describeCheckout(REPO_ROOT)?.branch);
  });

  it('answers detached for a detached HEAD', () => {
    // Arrange
    const root = servedWorktree(['--detach', 'origin/main']);

    // Act
    const branch = currentBranch(root);

    // Assert
    expect(branch).toBe('detached');
  });

  it('answers with nothing where there is no repository', () => {
    expect(currentBranch(outsideAnyCheckout())).toBeNull();
  });
});

/**
 * A repository with two commits, `origin/main` at the second, `origin/older` at
 * the first, and HEAD wherever `checkout` leaves it: the shape
 * `~/census-consoles.sh` gives a served worktree, without a remote to fetch.
 */
function servedWorktree(checkout: string[]): string {
  const dir = outsideAnyCheckout();
  const run = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  };
  run('init', '-q', '-b', 'work');
  run(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'one',
  );
  run('update-ref', 'refs/remotes/origin/older', 'HEAD');
  run(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'two',
  );
  run('update-ref', 'refs/remotes/origin/main', 'HEAD');
  run('checkout', '-q', ...checkout);

  return dir;
}

describe('labelBranch', () => {
  // Regression: the parent's console served pension-imss from a worktree
  // detached at origin/main and suggested `detached-<date>` (step 7, D22).
  it('names a HEAD detached at origin/main after main', () => {
    const root = servedWorktree(['--detach', 'origin/main']);
    const checkedOut = currentBranch(root)!;

    const branch = labelBranch(root, checkedOut);

    expect(checkedOut).toBe('detached');
    expect(branch).toBe('main');
  });

  it('keeps detached for a HEAD that is no remote branch tip', () => {
    const root = servedWorktree(['--detach', 'HEAD~1']);
    spawnSync('git', ['update-ref', '-d', 'refs/remotes/origin/older'], { cwd: root });
    const branch = labelBranch(root, currentBranch(root)!);

    expect(branch).toBe('detached');
  });

  it('names a HEAD at another remote tip after that branch', () => {
    const root = servedWorktree(['--detach', 'origin/older']);
    const branch = labelBranch(root, currentBranch(root)!);

    expect(branch).toBe('older');
  });

  it('keeps the checked-out branch when there is one', () => {
    const root = servedWorktree(['work']);
    const branch = labelBranch(root, currentBranch(root)!);

    expect(branch).toBe('work');
  });
});
