// @ts-check
//
// The gate, as data: the shared checks (`shared-checks.mjs`) this repository takes
// and its own (`project.mjs`), checked against each other as this file loads.
//
// `.husky/pre-push` runs it before anything reaches the remote, and so does
// `pnpm push`. A slow check added here is paid on every push by every person and by
// every Sandcastle branch.
//
// `pr.yml` is written out by hand; nothing generates it.
// `scripts/__tests__/gate-workflow.test.ts` holds it to the shape `project.mjs`
// names and fails when either changes alone. Where CI runs a check differently on
// purpose, or not at all, the check says so, as `ciCommand`, `ciSetup` or
// `notInCi`, with the reason.
//
// ONE GATE PER MACHINE, across checkouts. `run.mjs` takes a lock outside every
// checkout (`~/.cache/acceptance-gate/gate.lock`, one name for this repository
// and every child seeded from it) before its first check, and releases it on
// every way out. A second gate waits its turn and says once, in one sentence,
// whose turn it is and for how long it has run; `--no-wait` refuses at once with
// that sentence instead. Two gates at once bind the same e2e ports and double
// the load under `test`, whose suites then time out on code nobody touched. A
// lock whose pid is gone is taken over, and the receipt keeps the wait apart
// from the run. A suite run by hand takes no lock unless it is started through
// `with-lock.mjs`, which queues any other heavy command behind the same file.
//
// A WAIT INSIDE THE HOOK IS A CONNECTION HELD OPEN: git connects to the remote
// before it runs `pre-push`. `push.mjs` (`pnpm push`) verifies first and connects
// second, and is how a push that may have to wait its turn should be made.
import { GATE_CHECKS, OMITTED, TIERS } from './project.mjs';
import { resolveChecks } from './resolve-checks.mjs';
import { SHARED_CHECKS } from './shared-checks.mjs';

/** @typedef {import('./shared-checks.mjs').Check} Check */

/** @type {readonly Check[]} */
export const CHECKS = resolveChecks(SHARED_CHECKS, {
  entries: GATE_CHECKS,
  omitted: OMITTED,
  tiers: TIERS,
});

/**
 * A tier runs its own checks and every weaker tier's.
 *
 * @param {string} tier
 * @returns {readonly Check[]}
 */
export function checksFor(tier) {
  const reach = TIERS.indexOf(tier);

  return CHECKS.filter((check) => TIERS.indexOf(check.tier) <= reach);
}

/**
 * The `checks` matrix `pr.yml` has to hold, in the shape of its `include`.
 *
 * The workflow restates it in YAML and does not read it. The copy in YAML is the
 * one nobody can run locally, so `gate-workflow.test.ts` compares it with this.
 *
 * @returns {readonly { name: string, run: string }[]}
 */
export function checksMatrix() {
  return CHECKS.filter(
    (check) => check.job === 'checks' && check.notInCi === undefined,
  ).map(({ name, command, ciCommand }) => ({ name, run: ciCommand?.run ?? command }));
}
