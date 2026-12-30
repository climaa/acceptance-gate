import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { refuseStaleCheckout } from '../sandcastle-stale-checkout.mts';
import { disableAutoGc, removeScratch } from './scratch-remote';

/**
 * REAL behavioural tests against scratch repositories — no mocks of git. On
 * 2026-12-29 a run in a child project used a pipeline its own `origin/main` had
 * already replaced, and left four finished PRs open. An "origin" bare repo is
 * moved here by a second clone, and the host clone is what the run starts from.
 */

const LOOP = '.sandcastle/loop.mts';
const GATE = 'scripts/gate/run.mjs';

function git(dir: string, ...args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], {
    stdio: 'pipe',
    encoding: 'utf8',
  }).trim();
}

function write(dir: string, file: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), content);
}

function commit(dir: string, files: Record<string, string>): void {
  for (const [file, content] of Object.entries(files)) write(dir, file, content);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', Object.keys(files).join(' '));
}

function clone(origin: string, dir: string): void {
  execFileSync('git', ['clone', '-q', origin, dir], { stdio: 'pipe' });
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Sandcastle Test');
}

/** Runs the preflight on `cwd` and keeps what it printed and how it exited. */
function preflight(cwd: string, env: Record<string, string> = {}) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const exits: number[] = [];
  refuseStaleCheckout(cwd, {
    env,
    logger: {
      error: (line: string) => errors.push(line),
      warn: (line: string) => warnings.push(line),
    },
    exit: (code: number) => exits.push(code),
  });
  return { errors: errors.join('\n'), warnings: warnings.join('\n'), exits };
}

const STARTS = { errors: '', warnings: '', exits: [] };

describe('refuseStaleCheckout', () => {
  let root: string;
  let host: string;
  let other: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-stale-'));
    const origin = path.join(root, 'origin.git');
    host = path.join(root, 'host');
    other = path.join(root, 'other');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    disableAutoGc(origin);
    clone(origin, other);
    commit(other, {
      '.sandcastle/.gitignore': '.env\nlogs/\nworktrees/\n',
      [LOOP]: 'one',
      [GATE]: 'one',
      'apps/blog/page.tsx': 'one',
    });
    git(other, 'push', '-q', 'origin', 'main');
    clone(origin, host);
  });

  afterEach(() => {
    removeScratch(root);
  });

  /** A PR landing on GitHub: origin's main moves, the host has not fetched it. */
  function land(files: Record<string, string>): void {
    commit(other, files);
    git(other, 'push', '-q', 'origin', 'main');
  }

  it('lets a checkout level with origin/main start, and says nothing', () => {
    // Arrange: beforeEach's clone is level

    // Act
    const result = preflight(host);

    // Assert
    expect(result).toEqual(STARTS);
  });

  it('refuses a checkout behind on the pipeline: the files, and the command', () => {
    // Arrange
    land({ [LOOP]: 'two', [GATE]: 'two', 'apps/blog/page.tsx': 'two' });

    // Act
    const result = preflight(host);

    // Assert
    expect(result.exits).toEqual([1]);
    expect(result.errors.split('\n')).toEqual([
      'Refusing to start: origin/main holds a newer version of these pipeline files than ' +
        'this checkout.',
      `  ${LOOP}`,
      `  ${GATE}`,
      'Bring them up to date, then rerun `pnpm sandcastle`:',
      '  git merge origin/main',
    ]);
  });

  it('is satisfied once the command it prints has run', () => {
    // Arrange
    land({ [LOOP]: 'two' });
    const command = preflight(host).errors.split('\n').at(-1)!.trim();
    execFileSync('sh', ['-c', command], { cwd: host, stdio: 'pipe' });

    // Act
    const result = preflight(host);

    // Assert
    expect(result).toEqual(STARTS);
  });

  it('names a file origin/main added, one it deleted, and one with an accent', () => {
    // Arrange
    fs.rmSync(path.join(other, GATE));
    land({ '.sandcastle/new.mts': 'new', '.sandcastle/café.md': 'new' });

    // Act
    const result = preflight(host);

    // Assert
    expect(result.exits).toEqual([1]);
    expect(result.errors).toContain('  .sandcastle/new.mts\n');
    expect(result.errors).toContain('  .sandcastle/café.md\n');
    expect(result.errors).toContain(`  ${GATE}\n`);
  });

  it('does not refuse a checkout behind only outside the pipeline', () => {
    // Arrange
    land({ 'apps/blog/page.tsx': 'two' });

    // Act
    const result = preflight(host);

    // Assert
    expect(result).toEqual(STARTS);
  });

  it('does not refuse a branch that changes the pipeline and holds all of origin/main', () => {
    // Arrange
    land({ [LOOP]: 'two' });
    git(host, 'checkout', '-q', '-b', 'fix/loop');
    git(host, 'pull', '-q', '--ff-only', 'origin', 'main');
    commit(host, { [LOOP]: 'three' });
    write(host, GATE, 'not committed yet');

    // Act
    const result = preflight(host);

    // Assert
    expect(result).toEqual(STARTS);
  });

  it('refuses a branch that changes one pipeline file and is behind on another', () => {
    // Arrange
    git(host, 'checkout', '-q', '-b', 'fix/loop');
    commit(host, { [LOOP]: 'mine' });
    land({ [GATE]: 'two' });

    // Act
    const result = preflight(host);

    // Assert
    expect(result.exits).toEqual([1]);
    expect(result.errors).toContain(`  ${GATE}\n`);
    expect(result.errors).not.toContain(LOOP);
  });

  it('does not refuse a branch origin/main took in under another commit', () => {
    // Arrange: a squash merge — the same content, a commit the branch lacks
    git(host, 'checkout', '-q', '-b', 'fix/loop');
    commit(host, { [LOOP]: 'two' });
    land({ [LOOP]: 'two' });

    // Act
    const result = preflight(host);

    // Assert
    expect(result).toEqual(STARTS);
  });

  it('never compares git-ignored files', () => {
    // Arrange
    land({ [LOOP]: 'two' });
    write(host, '.sandcastle/.env', 'GH_TOKEN=x');
    write(host, '.sandcastle/logs/run.log', 'x');
    write(host, '.sandcastle/worktrees/a/file.txt', 'x');

    // Act
    const result = preflight(host);

    // Assert
    expect(result.errors).toContain(LOOP);
    expect(result.errors).not.toMatch(/\.env|logs\/|worktrees\//);
  });

  it('starts a stale checkout under SANDCASTLE_ALLOW_STALE=1, and says so', () => {
    // Arrange
    land({ [LOOP]: 'two' });

    // Act
    const result = preflight(host, { SANDCASTLE_ALLOW_STALE: '1' });

    // Assert
    expect(result.exits).toEqual([]);
    expect(result.errors).toBe('');
    expect(result.warnings).toContain('SANDCASTLE_ALLOW_STALE=1');
    expect(result.warnings).toContain(LOOP);
  });

  it('still refuses under any other value of SANDCASTLE_ALLOW_STALE', () => {
    // Arrange
    land({ [LOOP]: 'two' });

    // Act
    const result = preflight(host, { SANDCASTLE_ALLOW_STALE: '0' });

    // Assert
    expect(result.exits).toEqual([1]);
  });

  it('warns and lets the run start when the fetch fails', () => {
    // Arrange
    land({ [LOOP]: 'two' });
    git(host, 'remote', 'set-url', 'origin', path.join(root, 'gone.git'));

    // Act
    const result = preflight(host);

    // Assert
    expect(result.exits).toEqual([]);
    expect(result.errors).toBe('');
    expect(result.warnings).toMatch(/could not fetch origin\/main/);
  });

  it('warns and lets the run start when git cannot compare the two', () => {
    // Arrange: a history with no commit in common has no merge base
    git(host, 'checkout', '-q', '--orphan', 'unrelated');
    git(host, 'commit', '-q', '-m', 'unrelated');

    // Act
    const result = preflight(host);

    // Assert
    expect(result.exits).toEqual([]);
    expect(result.warnings).toMatch(/could not compare .* with origin\/main/);
  });
});
