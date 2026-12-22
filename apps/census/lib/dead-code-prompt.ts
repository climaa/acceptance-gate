/**
 * The SuperClaude prompts the Dead code card copies: one per count, and one for
 * boundaries nobody configured. The measurement keeps the counts and not the
 * paths behind them, so each prompt names the command that lists them, at the
 * version census measured with, and the key of its report to read.
 *
 * They name fallow's whole report on purpose: its `--unused-*` filters count
 * more than the report does, so a filtered list disagrees with the card.
 */
import type { Measurement } from './measurement.ts';

export type DeadCount = 'files' | 'exports' | 'types' | 'unlistedDeps' | 'cycles';

interface Work {
  /** The command, its flags and what to do, up to where the list comes from. */
  ask: (count: number) => string;
  /** The key of fallow's dead-code report that holds the list. */
  key: string;
  /** What to check first, and what each one becomes. */
  then: string;
  /** What to read in vulture's lines for a Python file; absent where it reports none. */
  python?: string;
}

const counted = (count: number, one: string, many: string) =>
  count === 1 ? `the 1 ${one}` : `the ${count} ${many}`;

const WORK: Readonly<Record<DeadCount, Work>> = {
  files: {
    ask: (n) =>
      `/sc:cleanup --type files --safe --interactive go through ${counted(n, 'file', 'files')} nothing imports`,
    key: 'unused_files',
    then: "first check whether a script, a config, a glob or a framework loads each one by name; delete it only if nothing does, and otherwise declare it in the unused-code tool's config, as an entry in fallow's, so it stops being counted",
    python: 'the modules whose every top-level name is unused',
  },
  exports: {
    ask: (n) =>
      `/sc:cleanup --type code --safe remove ${counted(n, 'export', 'exports')} nothing imports`,
    key: 'unused_exports',
    then: 'first check that no script, config or framework uses each one by name; drop the export keyword where its own file still uses it, and delete the code where nothing does',
    python: 'the unused functions and classes',
  },
  types: {
    ask: (n) =>
      `/sc:cleanup --type code --safe remove ${counted(n, 'exported type', 'exported types')} nothing references`,
    key: 'unused_types',
    then: 'drop the export keyword where its own file still uses it, and delete the type where nothing does',
  },
  unlistedDeps: {
    ask: (n) =>
      `/sc:implement declare ${counted(n, 'dependency', 'dependencies')} imported but missing from package.json`,
    key: 'unlisted_dependencies',
    then: 'add each one to the package.json of the workspace that imports it, at the version the lockfile already resolves, or remove the import if it is not needed',
  },
  cycles: {
    ask: (n) =>
      `/sc:implement break ${counted(n, 'import cycle', 'import cycles')} between modules`,
    key: 'circular_dependencies',
    then: 'move what the files of a cycle share into a module none of them imports back, without changing their behaviour',
  },
};

type Tools = Measurement['tools'];

/** Where the list is: fallow's report, vulture's lines, or both in a mixed repository. */
function sources({ key, python }: Work, { fallow, vulture }: Tools): string[] {
  return [
    ...(fallow === undefined
      ? []
      : [`${key} in npx -y fallow@${fallow} dead-code --format json`]),
    ...(vulture === undefined || python === undefined
      ? []
      : [`for Python, ${python} in uvx --from vulture==${vulture} vulture .`]),
  ];
}

/** The prompt a count's row copies; none at zero, or where no recorded tool can list it. */
export function deadCodePrompt(
  kind: DeadCount,
  count: number | undefined,
  tools: Tools,
): string | undefined {
  const work = WORK[kind];
  const lists = sources(work, tools);
  if (!count || lists.length === 0) return undefined;
  return `${work.ask(count)}, listed under ${lists.join(', and ')}: ${work.then}`;
}

/** The prompt for boundaries nobody configured; none where fallow, which checks them, did not run. */
export function boundariesPrompt({ fallow }: Tools): string | undefined {
  if (fallow === undefined) return undefined;
  return `/sc:implement propose the architecture boundaries for fallow to check: zones for the workspaces and folders that already exist and rules for which may import which, under boundaries in the fallow config; read what they catch with npx -y fallow@${fallow} architecture --boundaries, then stop for owner review before changing any import`;
}
