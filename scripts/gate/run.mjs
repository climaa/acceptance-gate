// @ts-check
//
// Runs the gate — the same checks CI runs, from `manifest.mjs`.
//
//   pnpm gate                     the fast tier, in the working tree
//   pnpm gate --tier full         adds the slow checks (visual-diff needs Docker)
//   pnpm gate --at <sha>          in a throwaway worktree at that commit
//   pnpm gate --list              the manifest as JSON, to read or to pipe
//   pnpm gate --verify [ref]      was this tree ever verified? (default HEAD)
//   pnpm gate --no-wait           refuse at once if another gate holds the machine
//
// One gate runs per machine, across checkouts: the runner takes `lock.mjs`'s lock
// before its first check, and a second gate waits for it, saying once whose turn
// it is. `--no-wait` refuses instead of waiting, with the same sentence.
//
// `--at` is not a convenience. `git push origin <branch>` does not require that
// branch to be checked out, and Sandcastle (`.sandcastle/main.mts`, the
// `[ci-trigger]` loop) pushes every agent branch from the host while the host
// sits on `main`. A hook that verified the working tree would there be testing
// `main` and reporting green for a branch whose contents it never read.
//
// The work lives beside this file: `args.mjs` reads the arguments, `checks.mjs`
// runs the checks, `receipt-report.mjs` answers `--verify` and `receipt-record.mjs`
// writes what a run leaves behind. This file is the command, and importing it runs
// the gate; import those instead.
import { fileURLToPath } from 'node:url';

import { parseArgs } from './args.mjs';
import { runChecks } from './checks.mjs';
import { acquire, lockPath, release, releaseOnExit } from './lock.mjs';
import { CHECKS, checksFor } from './manifest.mjs';
import { compareNodeVersion, readNvmrc } from './node-version.mjs';
import { recordReceipt, reportTimings } from './receipt-record.mjs';
import { reportReceipt } from './receipt-report.mjs';
import { planFor } from './sandbox.mjs';
import { worktreeAt } from './worktree.mjs';

/** Repo root: this file is two levels down. Resolved from the module URL rather
 *  than cwd, so a hook invoking it from anywhere still finds the repo. */
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Same shape as `packages/visual-diff/src/policy.mjs` — one exit vocabulary. */
const EXIT = { ok: 0, failed: 1, broken: 2 };

/**
 * The plan's checks, in the working tree or in a worktree at `at`, and what the
 * run leaves behind. The caller holds the machine's lock.
 *
 * @param {ReturnType<typeof planFor>} plan
 * @param {Pick<import('./args.mjs').GateArgs, 'at' | 'tier'>} args
 * @param {number} waitedMs
 * @returns {number}
 */
function runPlan({ checks, receipt }, { at, tier }, waitedMs) {
  const started = Date.now();
  const tree = at === undefined ? undefined : worktreeAt(at);

  try {
    const { failed, durationsMs, stopped } = runChecks(checks, tree?.root ?? REPO_ROOT);

    // Stopped by a signal: exit as it would have, with the lock released.
    if (stopped !== undefined) return stopped;

    const timings = { waitedMs, ranMs: Date.now() - started, durationsMs };

    reportTimings(timings);

    if (failed.length > 0) {
      process.stdout.write(
        `\n✗ gate (${tier}) — ${failed.map((c) => c.name).join(', ')}\n`,
      );

      return EXIT.failed;
    }

    process.stdout.write(`\n✓ gate (${tier}) — ${checks.length} check(s)\n`);

    // Only for a run of the working tree. `--at` checks a throwaway worktree at
    // another commit, and HEAD is not what was verified there.
    if (at === undefined && receipt) recordReceipt(REPO_ROOT, tier, timings);

    return EXIT.ok;
  } finally {
    tree?.dispose();
  }
}

/** @param {readonly string[]} argv @returns {number} */
export function run(argv) {
  const args = parseArgs(argv);

  if (args.problem !== undefined) {
    process.stdout.write(`✗ gate refused: ${args.problem}\n`);

    return EXIT.broken;
  }

  if (args.verify !== undefined) {
    return reportReceipt(args.verify, args.demanded) ? EXIT.ok : EXIT.failed;
  }

  if (args.list) {
    process.stdout.write(`${JSON.stringify(CHECKS)}\n`);

    return EXIT.ok;
  }

  // Before any check and before any worktree: a run on a Node other than the one
  // `.nvmrc` declares is refused outright, never warned about, so no receipt can
  // follow it. `--list` and `--verify` above read data and run nothing, so they
  // answer on any Node. Under `--at`, the `.nvmrc` of the commit being verified:
  // the receipt is for that tree, so the tree's declared Node is the one to match.
  const node = compareNodeVersion(
    readNvmrc(REPO_ROOT, args.at),
    process.version,
    args.at,
  );

  if (!node.ok) {
    process.stdout.write(node.message);

    return EXIT.broken;
  }

  // Inside the Sandcastle sandbox: every check but e2e, and no receipt — see
  // `sandbox.mjs`. On the host this is the tier's checks, and a receipt.
  const plan = planFor(checksFor(args.tier), process.env);

  if (plan.note !== undefined) process.stdout.write(`${plan.note}\n`);

  const lock = lockPath(process.env);
  const held = acquire({
    path: lock,
    checkout: REPO_ROOT.replace(/\/$/, ''),
    tier: args.tier,
    wait: args.wait,
  });

  if (!held.ok) {
    process.stdout.write(`${held.sentence}; --no-wait, so this one stops.\n`);

    return EXIT.broken;
  }

  releaseOnExit(lock);

  try {
    return runPlan(plan, args, held.waitedMs);
  } finally {
    release(lock);
  }
}

process.exitCode = run(process.argv.slice(2));
