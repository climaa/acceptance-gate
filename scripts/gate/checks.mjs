// @ts-check
//
// Running the manifest's checks, one after another, in one directory.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { withoutAmbientGit } from './git-env.mjs';
import { formatDuration, stopSignalExit } from './lock.mjs';
import { CHECK_ENV } from './project.mjs';
import { withLocalTurboCache } from './turbo-env.mjs';

/**
 * A check's outcome; a number is the exit code of a step a stop signal ended.
 *
 * @typedef {'passed' | 'failed' | number} Outcome
 */

/**
 * One check, in `root`. Inherits stdio: the point of a local gate is that the
 * failure reads the same as it does when run by hand.
 *
 * @param {import('./manifest.mjs').Check} check
 * @param {string} root
 * @returns {Outcome}
 */
function runCheck(check, root) {
  const cwd = check.cwd === undefined ? root : join(root, check.cwd);
  const steps =
    check.setup === undefined ? [check.command] : [check.setup, check.command];

  process.stdout.write(`\n→ ${check.name}\n`);

  for (const step of steps) {
    // `withoutAmbientGit`: a hook exports GIT_DIR, and a check that inherited
    // it would run git against the repository being pushed rather than the one
    // it is looking at (#163).
    const result = spawnSync(step, {
      cwd,
      shell: true,
      stdio: 'inherit',
      env: { ...CHECK_ENV, ...withLocalTurboCache(withoutAmbientGit()) },
    });

    // Ctrl-C reaches the step and this process alike, but the lock's signal
    // listener cannot run while `spawnSync` blocks, so the runner stops here
    // itself and exits as the signal would have made it.
    const stopped = stopSignalExit(result);

    if (stopped !== undefined) return stopped;

    if (result.status !== 0) {
      process.stdout.write(`\n✗ ${check.name} — ${check.why}\n`);

      return 'failed';
    }
  }

  return 'passed';
}

/**
 * Every check runs even after one fails, mirroring the workflow's
 * `fail-fast: false`: one push should report every problem it has, not the
 * first one alphabetically. A stop signal ends the run at once. Each check's time
 * is printed as it ends and kept, so that a gate getting slower has a name.
 *
 * @param {readonly import('./manifest.mjs').Check[]} checks
 * @param {string} root
 * @returns {{ failed: import('./manifest.mjs').Check[],
 *             durationsMs: Record<string, number>, stopped?: number }}
 */
export function runChecks(checks, root) {
  /** @type {import('./manifest.mjs').Check[]} */
  const failed = [];
  /** @type {Record<string, number>} */
  const durationsMs = {};

  for (const check of checks) {
    const started = Date.now();
    const outcome = runCheck(check, root);

    if (typeof outcome === 'number') return { failed, durationsMs, stopped: outcome };

    const took = Date.now() - started;

    durationsMs[check.name] = took;
    process.stdout.write(`  ${check.name} took ${formatDuration(took)}\n`);
    if (outcome === 'failed') failed.push(check);
  }

  return { failed, durationsMs };
}
