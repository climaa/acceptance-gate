// @ts-check
//
// What `pnpm gate`'s arguments ask for. `run.mjs`'s header lists them.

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

/**
 * @typedef {object} GateArgs
 * @property {boolean} list
 * @property {boolean} wait
 * @property {string | undefined} verify  The ref to look a receipt up for.
 * @property {string | undefined} at      The commit to check in a worktree.
 * @property {'fast' | 'full'} tier       The tier to run.
 * @property {'fast' | 'full' | undefined} demanded
 *   The tier only if one was named: beside `--verify`, `--tier` is the tier
 *   required of the receipt, not the tier to run.
 */

/** @param {readonly string[]} argv @returns {GateArgs} */
export function parseArgs(argv) {
  const tier = /** @type {'fast' | 'full'} */ (valueAfter(argv, '--tier') ?? 'fast');

  return {
    list: argv.includes('--list'),
    wait: !argv.includes('--no-wait'),
    verify: verifyRef(argv),
    at: valueAfter(argv, '--at'),
    tier,
    demanded: argv.includes('--tier') ? tier : undefined,
  };
}
