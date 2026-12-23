// @ts-check
//
// What `pnpm gate`'s arguments ask for. `run.mjs`'s header lists them.
import { TIERS } from './project.mjs';

/** The tier a bare `pnpm gate` runs: the weakest. */
const DEFAULT_TIER = TIERS[0] ?? 'fast';

/** The argument after `flag`, or `undefined` without the flag or a value.
 *  @param {readonly string[]} argv @param {string} flag @returns {string | undefined} */
function valueAfter(argv, flag) {
  const index = argv.indexOf(flag);

  return index === -1 ? undefined : argv[index + 1];
}

/** The ref `--verify` asks about: HEAD unless one is named.
 *  @param {readonly string[]} argv @returns {string | undefined} */
function verifyRef(argv) {
  if (!argv.includes('--verify')) return undefined;

  const ref = valueAfter(argv, '--verify');

  return ref === undefined || ref.startsWith('--') ? 'HEAD' : ref;
}

/** `fast or full`, `fast, release or full`.
 *  @param {readonly string[]} names @returns {string} */
const listed = (names) => names.join(', ').replace(/, ([^,]*)$/, ' or $1');

/** A tier nobody defined, as a sentence. Run as `fast` it would leave a receipt
 *  naming a tier no `--verify` looks for, and beside `--verify` it would let a
 *  fast receipt answer for whatever was meant.
 *  @param {string} tier @returns {string | undefined} */
const tierProblem = (tier) =>
  TIERS.includes(tier)
    ? undefined
    : `--tier ${tier} is not a tier; it is ${listed(TIERS)}`;

/**
 * @typedef {object} GateArgs
 * @property {boolean} list
 * @property {boolean} wait
 * @property {string | undefined} verify  The ref to look a receipt up for.
 * @property {string | undefined} at      The commit to check in a worktree.
 * @property {string} tier       The tier to run.
 * @property {string | undefined} demanded
 *   The tier only if one was named: beside `--verify`, `--tier` is the tier
 *   required of the receipt, not the tier to run.
 * @property {string | undefined} problem  Why these arguments ask for nothing.
 */

/** @param {readonly string[]} argv @returns {GateArgs} */
export function parseArgs(argv) {
  const tier = valueAfter(argv, '--tier') ?? DEFAULT_TIER;

  return {
    list: argv.includes('--list'),
    wait: !argv.includes('--no-wait'),
    verify: verifyRef(argv),
    at: valueAfter(argv, '--at'),
    tier,
    demanded: argv.includes('--tier') ? tier : undefined,
    problem: tierProblem(tier),
  };
}
