import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterEach, describe, expect, it } from 'vitest';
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-locks-'));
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
    const dir = lockDir();

    const held = acquireWorktreeLock(dir, 'pension-imss', 4242);

    expect(held).not.toBeNull();
    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '4242\n',
    );
  });

  it('creates the lock directory when the script has not yet', () => {
    const dir = path.join(lockDir(), 'locks');

    expect(acquireWorktreeLock(dir, 'torn')).not.toBeNull();
    expect(fs.existsSync(path.join(dir, 'torn.lock'))).toBe(true);
  });

  it('answers null while a live process holds it, and leaves it alone', () => {
    const dir = lockDir();
    const lock = seed(dir, String(process.pid));

    expect(acquireWorktreeLock(dir, 'pension-imss', 4242)).toBeNull();
    expect(fs.readFileSync(path.join(lock, 'pid'), 'utf8')).toBe(String(process.pid));
  });

  // The script's own rule: a holder that is gone, or never wrote its pid, held
  // nothing.
  it.each([
    ['a dead pid', DEAD_PID],
    ['no pid file', undefined],
    ['a pid that is not a number', 'nobody'],
  ])('clears a stale lock with %s and takes it', (_, pid) => {
    const dir = lockDir();
    seed(dir, pid);

    const held = acquireWorktreeLock(dir, 'pension-imss', 4242);

    expect(held).not.toBeNull();
    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '4242\n',
    );
  });

  // Two consoles cleared the same stale lock and the other one took it: this
  // handle's release must leave the winner's lock where it is.
  it('leaves a lock another holder took in its place', () => {
    const dir = lockDir();
    const held = acquireWorktreeLock(dir, 'pension-imss', 4242)!;
    fs.writeFileSync(path.join(dir, 'pension-imss.lock', 'pid'), '5151\n');

    held.release();

    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '5151\n',
    );
  });

  it('releases once, removing the lock', () => {
    const dir = lockDir();
    const held = acquireWorktreeLock(dir, 'pension-imss', 4242)!;

    held.release();
    // A second capture took it in between; a stale handle must not free theirs.
    acquireWorktreeLock(dir, 'pension-imss', 5151);
    held.release();

    expect(fs.readFileSync(path.join(dir, 'pension-imss.lock', 'pid'), 'utf8')).toBe(
      '5151\n',
    );
  });
});
