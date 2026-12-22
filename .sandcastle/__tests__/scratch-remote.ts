// The two steps every suite that pushes to a scratch bare remote shares. Named
// without `.test` so vitest does not collect it, like helpers.ts.

import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const ATTEMPTS = 10;
const RETRY_DELAY_MS = 50;

const sleep = (ms: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Stop a bare remote from starting maintenance when it receives a push: it runs
 * detached, outlives the push, and writes while the suite deletes the remote.
 * The file is named, so a `GIT_DIR` in the environment cannot redirect the write.
 */
export function disableAutoGc(remote: string): void {
  const config = join(remote, 'config');
  execFileSync('git', ['config', '--file', config, 'receive.autogc', 'false']);
}

/**
 * Delete a scratch directory something may still be writing in.
 *
 * Not `rmSync`'s own `maxRetries`: on Node 22 it deletes the children once and
 * then retries only the `rmdir`, so a file written late fails every retry. Each
 * attempt here lists the directory again.
 */
export function removeScratch(dir: string): void {
  for (let attempt = 1; ; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code !== 'ENOTEMPTY' || attempt === ATTEMPTS) throw error;
      sleep(attempt * RETRY_DELAY_MS);
    }
  }
}
