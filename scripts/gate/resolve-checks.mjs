// @ts-check
//
// One repository's checks, from the shared ones and what `project.mjs` says of them.
//
// It throws rather than guesses. A shared check that arrives with a new version of
// the core and that a repository neither takes nor omits would otherwise be missing
// from its gate with nothing to say so, and a gate that silently checks less is the
// one failure no check can report.

/** @typedef {import('./shared-checks.mjs').Check} Check */

/**
 * One line of a repository's list: a shared check by name, a shared check with some
 * of its fields replaced, or a check of the repository's own, whole.
 *
 * @typedef {string | ({ shared: string } & Partial<Check>) | Check} Entry
 */

/** @param {Entry} entry @returns {string} */
function nameOf(entry) {
  if (typeof entry === 'string') return entry;

  return 'shared' in entry ? entry.shared : entry.name;
}

/** Does the entry claim to be a shared check? @param {Entry} entry */
const isShared = (entry) => typeof entry === 'string' || 'shared' in entry;

/** The names that appear more than once. @param {readonly string[]} names */
const repeated = (names) =>
  [...new Set(names)].filter((name) => names.indexOf(name) !== names.lastIndexOf(name));

/**
 * What is wrong with the list and the omissions, one sentence each.
 *
 * @param {readonly Check[]} shared
 * @param {readonly Entry[]} entries
 * @param {Readonly<Record<string, string>>} omitted
 * @returns {string[]}
 */
function listProblems(shared, entries, omitted) {
  const known = new Set(shared.map((check) => check.name));
  const names = entries.map(nameOf);
  const listed = new Set(names);

  return [
    ...repeated(names).map((name) => `${name} is listed twice`),
    ...entries
      .filter((entry) => isShared(entry) && !known.has(nameOf(entry)))
      .map((entry) => `${nameOf(entry)} is not a shared check`),
    ...entries
      .filter((entry) => !isShared(entry) && known.has(nameOf(entry)))
      .map((entry) => `${nameOf(entry)} is a shared check, so it is not one of its own`),
    ...[...known]
      .filter((name) => !listed.has(name) && !(omitted[name] ?? '').trim())
      .map((name) => `${name} is neither listed nor omitted with a reason`),
    ...Object.keys(omitted)
      .filter((name) => listed.has(name) || !known.has(name))
      .map((name) => `${name} is omitted but ${listed.has(name) ? 'listed' : 'unknown'}`),
  ];
}

/**
 * @param {readonly Check[]} shared
 * @param {{ entries: readonly Entry[], omitted: Readonly<Record<string, string>>,
 *           tiers: readonly string[] }} project
 * @returns {readonly Check[]}
 */
export function resolveChecks(shared, { entries, omitted, tiers }) {
  const problems = listProblems(shared, entries, omitted);
  const byName = new Map(shared.map((check) => [check.name, check]));
  const checks = entries.map((entry) => {
    if (!isShared(entry)) return /** @type {Check} */ (entry);

    const { shared: _, ...own } = typeof entry === 'string' ? { shared: entry } : entry;

    return /** @type {Check} */ ({ ...byName.get(nameOf(entry)), ...own });
  });

  problems.push(
    ...checks
      .filter(({ tier }) => tier !== undefined && !tiers.includes(tier))
      .map(({ name, tier }) => `${name} is in the ${tier} tier, which does not exist`),
  );

  if (problems.length > 0) {
    throw new Error(`scripts/gate/project.mjs: ${problems.join('; ')}`);
  }

  return checks;
}
