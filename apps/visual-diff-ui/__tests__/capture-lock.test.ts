import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquireWorktreeLock } from '../lib/capture-lock';

/**
 * The served worktree's lock, in the morning script's own format: a directory,
 * and a `pid` file naming its holder (`acquire` in `census-consoles.sh`).
 */

const temporaryDirs: string[] = [];

afterEach(() => {
  for (const dir of temporaryDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

function lockDir(): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-locks-')));
  temporaryDirs.push(dir);

  return dir;
}

/** A lock as the script leaves it, held by `pid` (or by nobody, with no file). */
function seed(dir: string, pid?: string): string {
  const lock = path.join(dir, 'pension-imss.lock');
  fs.mkdirSync(lock);
  if (pid !== undefined) fs.writeFileSync(path.join(lock, 'pid'), pid);

  return lock;
}

/** A pid no process has: past the kernel's ceiling on every platform this runs on. */
const DEAD_PID = '2147483646';

describe('acquireWorktreeLock', () => {
  it('takes a free lock in the script’s format', () => {
    // Arrange
    const dir = lockDir();

    // Act
    const held = acquireWorktreeLock(dir, 'pension-imss', 4242);

    // Assert
    expect(held).not.toBeNull();
    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '4242\n',
    );
  });

  it('creates the lock directory when the script has not yet', () => {
    // Arrange
    const dir = path.join(lockDir(), 'locks');

    // Act
    const held = acquireWorktreeLock(dir, 'torn');

    // Assert
    expect(held).not.toBeNull();
    expect(fs.existsSync(path.join(dir, 'torn.lock'))).toBe(true);
  });

  it('answers null while a live process holds it, and leaves it alone', () => {
    // Arrange
    const dir = lockDir();
    const lock = seed(dir, String(process.pid));

    // Act
    const held = acquireWorktreeLock(dir, 'pension-imss', 4242);

    // Assert
    expect(held).toBeNull();
    expect(fs.readFileSync(path.join(lock, 'pid'), 'utf8')).toBe(String(process.pid));
  });

  // The script's own rule: a holder that is gone, or never wrote its pid, held
  // nothing.
  it.each([
    ['a dead pid', DEAD_PID],
    ['no pid file', undefined],
    ['a pid that is not a number', 'nobody'],
  ])('clears a stale lock with %s and takes it', (_, pid) => {
    // Arrange
    const dir = lockDir();
    seed(dir, pid);

    // Act
    const held = acquireWorktreeLock(dir, 'pension-imss', 4242);

    // Assert
    expect(held).not.toBeNull();
    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '4242\n',
    );
  });

  // Two consoles cleared the same stale lock and the other one took it: this
  // handle's release must leave the winner's lock where it is.
  it('leaves a lock another holder took in its place', () => {
    // Arrange
    const dir = lockDir();
    const held = acquireWorktreeLock(dir, 'pension-imss', 4242)!;
    fs.writeFileSync(path.join(dir, 'pension-imss.lock', 'pid'), '5151\n');

    // Act
    held.release();

    // Assert
    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '5151\n',
    );
  });

  it('releases once, removing the lock', () => {
    // Arrange
    const dir = lockDir();
    const held = acquireWorktreeLock(dir, 'pension-imss', 4242)!;

    // Act
    held.release();
    // A second capture took it in between; a stale handle must not free theirs.
    acquireWorktreeLock(dir, 'pension-imss', 5151);
    held.release();

    // Assert
    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '5151\n',
    );
  });

  // Another console took the lock after this one looked and found none. Only
  // `existsSync` is replaced, to answer as it did before the other took it: the
  // take itself meets the real lock on disk.
  it('answers null when the lock is taken between the look and the take', async () => {
    // Arrange
    const dir = lockDir();
    const lock = seed(dir, String(process.pid));
    vi.resetModules();
    const real = await vi.importActual<typeof import('node:fs')>('node:fs');
    vi.doMock('node:fs', () => ({ ...real, existsSync: () => false }));

    try {
      const { acquireWorktreeLock: acquire } = await import('../lib/capture-lock');

      // Act
      const held = acquire(dir, 'pension-imss', 4242);

      // Assert
      expect(held).toBeNull();
      expect(fs.readFileSync(path.join(lock, 'pid'), 'utf8')).toBe(String(process.pid));
    } finally {
      vi.doUnmock('node:fs');
      vi.resetModules();
    }
  });
});
