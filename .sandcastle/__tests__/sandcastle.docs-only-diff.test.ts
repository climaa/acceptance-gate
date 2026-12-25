import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { isDocsOnlyDiff } from '../sandcastle-build-verify.mts';
import { disableAutoGc, removeScratch } from './scratch-remote';

/**
 * Whether a branch may skip `pnpm build`, asked of real git on a scratch
 * repository. The rule over a file list is pure and tested in
 * sandcastle.build-verify.test.ts; here it is the diff that feeds it. It takes
 * no `cwd`, so each case runs with the process moved into the scratch checkout.
 */

const BRANCH = 'sandcastle/issue-7-the-thing';

function git(dir: string, args: string[]): void {
  execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
}

function commitFile(dir: string, file: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), `${file}\n`);
  git(dir, ['add', file]);
  git(dir, ['commit', '-q', '-m', file]);
}

describe('isDocsOnlyDiff', () => {
  const startedIn = process.cwd();
  let root: string;
  let dir: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-docs-only-'));
    dir = path.join(root, 'checkout');
    const remote = path.join(root, 'remote.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    disableAutoGc(remote);
    execFileSync('git', ['init', '-q', '-b', 'main', dir]);
    git(dir, ['config', 'user.email', 'test@example.com']);
    git(dir, ['config', 'user.name', 'Sandcastle Test']);
    commitFile(dir, 'README.md');
    git(dir, ['remote', 'add', 'origin', remote]);
    git(dir, ['push', '-q', 'origin', 'main']);
    git(dir, ['checkout', '-q', '-b', BRANCH]);
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(startedIn);
    removeScratch(root);
  });

  it('is true for a branch that touched only docs', () => {
    // Arrange
    commitFile(dir, 'docs/guide.md');
    commitFile(dir, 'LICENSE');

    // Act
    const docsOnly = isDocsOnlyDiff(BRANCH);

    // Assert
    expect(docsOnly).toBe(true);
  });

  it('is false when any commit of the branch touched code, not just its last one', () => {
    // Arrange
    commitFile(dir, 'src/index.ts');
    commitFile(dir, 'docs/guide.md');

    // Act
    const docsOnly = isDocsOnlyDiff(BRANCH);

    // Assert
    expect(docsOnly).toBe(false);
  });

  it('is true for a branch with no changes', () => {
    // Arrange & Act
    const docsOnly = isDocsOnlyDiff(BRANCH);

    // Assert
    expect(docsOnly).toBe(true);
  });

  it('ignores code that landed on origin/main after the branch started', () => {
    // Arrange
    commitFile(dir, 'docs/guide.md');
    git(dir, ['checkout', '-q', 'main']);
    commitFile(dir, 'src/index.ts');
    git(dir, ['push', '-q', 'origin', 'main']);

    // Act
    const docsOnly = isDocsOnlyDiff(BRANCH);

    // Assert
    expect(docsOnly).toBe(true);
  });

  it('compares with origin/main, not with a local main that moved on its own', () => {
    // Arrange: the code commit is on local main too, and never pushed.
    commitFile(dir, 'src/index.ts');
    git(dir, ['branch', '-f', 'main', BRANCH]);

    // Act
    const docsOnly = isDocsOnlyDiff(BRANCH);

    // Assert
    expect(docsOnly).toBe(false);
  });

  it('is false when git cannot answer, so the build runs', () => {
    // Arrange & Act
    const docsOnly = isDocsOnlyDiff('sandcastle/issue-8-never-created');

    // Assert
    expect(docsOnly).toBe(false);
  });
});
