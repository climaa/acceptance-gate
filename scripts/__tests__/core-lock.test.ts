import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  LOCK_FILE,
  checkLock,
  writeLock,
  // @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
} from '../gate/core-lock.mjs';

/**
 * The lock a child keeps of the core it copied. Every case is a real pair of
 * repositories in a scratch directory: what counts as core is git's list of files,
 * so a faked one would test the fake. No scope here is a real repository's: this file is
 * core too, and a real one would be rewritten in that repository's copy.
 */
const SCRIPT = resolve('scripts/gate/core-lock.mjs');
const SOURCE = 'packages/logger/src/index.ts';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'core-lock-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'gc.auto=0', ...args],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );

function put(repo: string, file: string, text: string) {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
}

/** A repository whose `origin` is itself, with `files` committed on `main`. */
function repository(name: string, scope: string, files: Record<string, string>) {
  const repo = join(dir, name);
  put(repo, 'packages/logger/package.json', JSON.stringify({ name: `${scope}/logger` }));
  for (const [file, text] of Object.entries(files)) put(repo, file, text);
  git(repo, 'init', '--quiet', '--initial-branch=main');
  git(repo, 'remote', 'add', 'origin', repo);
  git(repo, 'add', '.');
  git(repo, 'commit', '--quiet', '--no-verify', '-m', 'seed');
  return repo;
}

/** The mark that says a checkout is the repository the others copy from. */
const MARK = { 'scripts/core-sync.mjs': 'the parent alone' };

const parentOf = (files: Record<string, string> = {}) =>
  repository('parent', '@parent', {
    ...MARK,
    [SOURCE]: "import '@parent/logger';\n",
    'scripts/gate/run.mjs': 'shared\n',
    'scripts/gate/project.mjs': "the parent's answer\n",
    ...files,
  });

const childOf = (files: Record<string, string> = {}) =>
  repository('child', '@child', {
    [SOURCE]: "import '@child/logger';\n",
    'scripts/gate/run.mjs': 'shared\n',
    'scripts/gate/project.mjs': "the child's answer\n",
    ...files,
  });

/** A child with its lock written, ready to be edited. */
function lockedChild() {
  const child = childOf();
  writeLock(child, parentOf());
  return child;
}

describe('checkLock', () => {
  it('finds nothing in a child whose copy differs by its scope alone', () => {
    // Arrange
    const child = lockedChild();

    // Act
    const problems = checkLock(child);

    // Assert
    expect(problems).toEqual([]);
  });

  it('names a core file edited in the child, before it is committed', () => {
    // Arrange
    const child = lockedChild();
    put(child, SOURCE, "import '@child/logger';\n// a fix made here\n");

    // Act
    const problems = checkLock(child);

    // Assert
    expect(problems).toEqual([`edited: ${SOURCE}`]);
  });

  it('names a core file the child deleted', () => {
    // Arrange
    const child = lockedChild();
    rmSync(join(child, 'scripts/gate/run.mjs'));

    // Act
    const problems = checkLock(child);

    // Assert
    expect(problems).toEqual(['missing: scripts/gate/run.mjs']);
  });

  it('names a file added to a core folder, git told of it or not', () => {
    // Arrange
    const child = lockedChild();
    put(child, 'scripts/mine.mjs', '1');

    // Act
    const problems = checkLock(child);

    // Assert
    expect(problems).toEqual(['added: scripts/mine.mjs']);
  });

  it('passes over a file git ignores', () => {
    // Arrange
    const child = lockedChild();
    put(child, '.gitignore', '.env\n');
    put(child, '.sandcastle/.env', 'TOKEN=1');

    // Act
    const problems = checkLock(child);

    // Assert
    expect(problems).toEqual([]);
  });

  it('leaves the child its own answers', () => {
    // Arrange
    const child = lockedChild();
    put(child, 'scripts/gate/project.mjs', 'another answer\n');

    // Act
    const problems = checkLock(child);

    // Assert
    expect(problems).toEqual([]);
  });

  it('says a lock that is not there is not there', () => {
    // Arrange
    const child = childOf();

    // Act
    const problems = checkLock(child);

    // Assert
    expect(problems).toEqual([`${LOCK_FILE} is not there`]);
  });
});

describe('writeLock', () => {
  it('names the parent commit it was written from', () => {
    // Arrange
    const parent = parentOf();
    const child = childOf();

    // Act
    writeLock(child, parent);

    // Assert
    const lock = JSON.parse(readFileSync(join(child, LOCK_FILE), 'utf8'));
    expect(lock.parent).toBe(git(parent, 'rev-parse', 'HEAD').trim());
  });

  it('writes digests no scanner takes for a secret or a personal number', () => {
    // Arrange
    const child = childOf();

    // Act
    const { files } = writeLock(child, parentOf());

    // Assert
    const digests = Object.values(files);
    expect(digests).toHaveLength(2);
    for (const digest of digests) expect(digest).toMatch(/^[a-p]{8}( [a-p]{8}){3}$/);
  });

  it('refuses a child whose file is not the parent’s, and writes nothing', () => {
    // Arrange
    const parent = parentOf();
    const child = childOf({ [SOURCE]: 'a fix made here\n' });

    // Act
    const write = () => writeLock(child, parent);

    // Assert
    expect(write).toThrow(`packages/logger (1): src/index.ts`);
    expect(existsSync(join(child, LOCK_FILE))).toBe(false);
  });

  it('reads what the parent merged, not what is being edited there', () => {
    // Arrange
    const parent = parentOf();
    const child = childOf();
    put(parent, SOURCE, 'not merged\n');

    // Act
    writeLock(child, parent);

    // Assert
    expect(checkLock(child)).toEqual([]);
  });

  it('refuses another child in the parent’s place', () => {
    // Arrange
    const child = childOf();
    const sibling = repository('sibling', '@sibling', {
      [SOURCE]: "import '@sibling/logger';\n",
    });

    // Act
    const write = () => writeLock(child, sibling);

    // Assert
    expect(write).toThrow('is not the repository the core is copied from');
  });

  it('asks a child with no manual for no manual kit', () => {
    // Arrange
    const parent = parentOf({ 'packages/manual-kit/src/index.ts': '1' });
    const child = childOf();

    // Act
    writeLock(child, parent);

    // Assert
    expect(checkLock(child)).toEqual([]);
  });
});

describe('the command', () => {
  const run = (cwd: string, ...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });

  it('exits 1 on an edited file and says where the edit belongs', () => {
    // Arrange
    const child = lockedChild();
    put(child, SOURCE, 'edited\n');

    // Act
    const { status, stderr } = run(child);

    // Assert
    expect(status).toBe(1);
    expect(stderr).toContain(`edited: ${SOURCE}`);
    expect(stderr).toContain('node scripts/gate/core-lock.mjs --write <parent checkout>');
  });

  it('exits 0 once the lock is written', () => {
    // Arrange
    const child = childOf();
    const parent = parentOf();

    // Act
    const written = run(child, '--write', parent);
    const checked = run(child);

    // Assert
    expect([written.status, checked.status]).toEqual([0, 0]);
  });

  it('exits 2 when --write names no checkout', () => {
    // Arrange
    const child = childOf();

    // Act
    const { status, stderr } = run(child, '--write');

    // Assert
    expect(status).toBe(2);
    expect(stderr).toContain('usage:');
  });
});
