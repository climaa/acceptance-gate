import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { refreshBase } from '../sandcastle-git.mts';
import { disableAutoGc, removeScratch } from './scratch-remote';

/**
 * REAL behavioural tests against scratch repositories — no mocks. The planner
 * bind-mounts the host checkout and reads its `origin/main` and `main`; a merge
 * lands on GitHub, never on the host, so refreshBase is what brings the two up
 * to date before each plan. Here an "origin" bare repo is moved by a second
 * clone (the simulated merge), and the host clone is refreshed.
 */

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], {
    stdio: 'pipe',
    encoding: 'utf8',
  }).trim();
}

function identify(dir: string): void {
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Sandcastle Test']);
}

function commitIn(dir: string, file: string): string {
  fs.writeFileSync(path.join(dir, file), file);
  git(dir, ['add', file]);
  git(dir, ['commit', '-q', '-m', file]);
  return git(dir, ['rev-parse', 'HEAD']);
}

describe('refreshBase', () => {
  let root: string;
  let host: string;
  let other: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-refresh-'));
    const origin = path.join(root, 'origin.git');
    host = path.join(root, 'host');
    other = path.join(root, 'other');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    disableAutoGc(origin);
    execFileSync('git', ['clone', '-q', origin, other], { stdio: 'pipe' });
    identify(other);
    commitIn(other, 'first.txt');
    git(other, ['push', '-q', 'origin', 'main']);
    execFileSync('git', ['clone', '-q', origin, host], { stdio: 'pipe' });
    identify(host);
  });

  afterEach(() => {
    removeScratch(root);
  });

  /** The merge phase landing a branch: origin's main moves, the host's does not. */
  function landOnOrigin(file: string): string {
    const sha = commitIn(other, file);
    git(other, ['push', '-q', 'origin', 'main']);
    return sha;
  }

  it('returns the new head and fast-forwards main when the host is on it', () => {
    // Arrange
    const merged = landOnOrigin('merged.txt');

    // Act
    const head = refreshBase(host);

    // Assert
    expect(head).toBe(merged);
    expect(git(host, ['rev-parse', 'origin/main'])).toBe(merged);
    expect(git(host, ['rev-parse', 'main'])).toBe(merged);
    expect(fs.existsSync(path.join(host, 'merged.txt'))).toBe(true);
  });

  it('fast-forwards main when the host is on another branch', () => {
    // Arrange
    git(host, ['checkout', '-q', '-b', 'sandcastle/issue-1-x']);
    const merged = landOnOrigin('merged.txt');

    // Act
    const head = refreshBase(host);

    // Assert
    expect(head).toBe(merged);
    expect(git(host, ['rev-parse', 'refs/heads/main'])).toBe(merged);
    expect(git(host, ['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('sandcastle/issue-1-x');
  });

  it('leaves a diverged main alone and still returns origin’s head', () => {
    // Arrange
    const local = commitIn(host, 'local.txt');
    const merged = landOnOrigin('merged.txt');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    // Act
    const head = refreshBase(host);

    // Assert
    expect(head).toBe(merged);
    expect(git(host, ['rev-parse', 'main'])).toBe(local);
    expect(warn.mock.calls.join('\n')).toMatch(/could not fast-forward main/);
    warn.mockRestore();
  });

  it('returns null when origin cannot be reached', () => {
    // Arrange
    git(host, ['remote', 'set-url', 'origin', path.join(root, 'gone.git')]);

    // Act
    const head = refreshBase(host);

    // Assert
    expect(head).toBeNull();
  });
});
