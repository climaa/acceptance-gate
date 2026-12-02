import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * The served worktree's lock, shared with the morning script (D12).
 *
 * `~/census-consoles.sh` resets every worktree at 07:30, and takes
 * `<locks>/<repo>.lock` before it does. A capture reads the same tree for minutes,
 * so it takes the same lock, in the script's own format — `acquire` there: `mkdir`
 * the lock, then a `pid` file holding the holder's pid. A lock whose pid is gone is
 * stale and cleared, the way `acquire` clears it. A lock a live pid holds is the
 * answer: the capture is refused, never queued.
 *
 * Unset `VISUAL_DIFF_LOCK_DIR`, no lock is taken: `pnpm dev` and the e2e suite run
 * no morning sync to race.
 */

/** The variable naming the directory the morning script keeps its locks in. */
export const LOCK_DIR_ENV = 'VISUAL_DIFF_LOCK_DIR';

const PID_FILE = 'pid';

/** Whether `pid` names a running process. `kill(pid, 0)` sends nothing; EPERM
 *  means the process exists and belongs to someone else, which still holds. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch (cause) {
    return (cause as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The pid a lock records, or null for none or one that is not a number — which
 *  the script reads as stale too. */
function holder(lock: string): number | null {
  try {
    const pid = Number.parseInt(fs.readFileSync(path.join(lock, PID_FILE), 'utf8'), 10);

    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function tryTake(lock: string, pid: number): boolean {
  try {
    fs.mkdirSync(lock);
  } catch {
    return false;
  }
  fs.writeFileSync(path.join(lock, PID_FILE), `${pid}\n`);

  return true;
}

/** A held lock: `release` removes it, and only once. */
export interface HeldLock {
  release: () => void;
}

/**
 * Take `<lockDir>/<repo>.lock` for `pid`, or answer null when a live process
 * holds it. A stale lock is cleared and taken.
 */
export function acquireWorktreeLock(
  lockDir: string,
  repo: string,
  pid: number = process.pid,
): HeldLock | null {
  fs.mkdirSync(lockDir, { recursive: true });
  const lock = path.join(lockDir, `${repo}.lock`);

  if (fs.existsSync(lock)) {
    const owner = holder(lock);
    if (owner !== null && alive(owner)) return null;
    fs.rmSync(lock, { recursive: true, force: true });
  }
  if (!tryTake(lock, pid)) return null;

  let held = true;

  return {
    // Only a lock that still names this holder is removed. Two consoles clearing
    // the same stale lock can race, and the one that lost must not free the
    // winner's lock on its way out.
    release: () => {
      if (!held) return;
      held = false;
      if (holder(lock) === pid) fs.rmSync(lock, { recursive: true, force: true });
    },
  };
}
