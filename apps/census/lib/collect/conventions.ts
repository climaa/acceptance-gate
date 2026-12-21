/**
 * What a framework or a CLI loads by convention, read from tracked files alone,
 * running nothing of the repository. fallow and vulture follow imports, so a file
 * only a CLI reads by its place, or a dependency only a `package.json` script
 * calls through its binary, comes out dead though it is not:
 *
 * - A react-email workspace: its `email build | dev | export` scripts read every
 *   template under `emails/` (or the script's `--dir`), and the CLI loads its
 *   preview UI, `@react-email/ui`.
 * - Alembic: an `alembic.ini` names its `script_location`, whose `env.py` and
 *   `versions/*.py` Alembic loads.
 * - A config file a CLI reads by name: `<binary>.config.ts` beside the
 *   `package.json` whose script calls `<binary>`, when that `package.json`
 *   declares the dependency the binary comes from.
 *
 * A JavaScript or TypeScript entry point keeps alive what it imports, relative
 * import by relative import, and the dependencies those files import by name;
 * a `.tsx` or `.jsx` one keeps `react`, which its JSX compiles to. Census drops
 * these from what fallow and vulture report, never from what they read: a file
 * nothing loads, in the same workspace, is still dead.
 */
import { posix } from 'node:path';

import type { FallowReports } from './health.ts';

/** Every path repo-relative; a dependency as `<package.json path>:<name>`. */
export interface ConventionLoads {
  files: ReadonlySet<string>;
  dependencies: ReadonlySet<string>;
}

/** A tracked file's text, or `undefined` when it cannot be read. */
export type ReadTracked = (path: string) => string | undefined;

/** A binary whose package is not named after it, and what it reads besides. */
interface Cli {
  package: string;
  /** Dependencies the CLI loads itself, when declared. */
  loads: readonly string[];
  /** The directory it reads every file of, relative to the package.json: a flag's value, else the default. */
  reads?: { flags: readonly string[]; otherwise: string };
}

const CLIS: Readonly<Record<string, Cli>> = {
  email: {
    package: 'react-email',
    loads: ['@react-email/ui', '@react-email/preview-server'],
    reads: { flags: ['--dir', '-d'], otherwise: 'emails' },
  },
};

const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const JSX = /\.[jt]sx$/;
const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
const CONFIG_EXTENSIONS = ['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs'];
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
] as const;
/** Words that run the command after them: an env setter or a package runner. */
const RUNNERS = new Set(['npx', 'pnpx', 'bunx', 'exec', 'cross-env', 'dotenv', '--']);
const PACKAGE_MANAGERS = new Set(['pnpm', 'yarn', 'npm', 'bun']);

/** One command of a script: the binary it runs and the words after it. */
interface Command {
  binary: string;
  args: string[];
}

const isEnv = (word: string) => /^[A-Za-z_]\w*=/.test(word);
const isRunner = (word: string) =>
  isEnv(word) || RUNNERS.has(word) || PACKAGE_MANAGERS.has(word);

/** The commands a `package.json` script runs, split at `&&`, `||`, `;` and `|`. */
export function scriptCommands(script: string): Command[] {
  return script.split(/&&|\|\||[;|]/).flatMap((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const start = words.findIndex((word) => !isRunner(word));
    if (start === -1) return [];
    return [{ binary: words[start]!, args: words.slice(start + 1) }];
  });
}

interface Manifest {
  path: string;
  dir: string;
  declared: Set<string>;
  commands: Command[];
}

function readManifest(path: string, read: ReadTracked): Manifest | undefined {
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(read(path) ?? '') as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const declared = new Set(
    DEPENDENCY_FIELDS.flatMap((field) => Object.keys(json[field] ?? {})),
  );
  const scripts = Object.values((json.scripts ?? {}) as Record<string, unknown>);
  return {
    path,
    dir: posix.dirname(path),
    declared,
    commands: scripts
      .filter((s): s is string => typeof s === 'string')
      .flatMap(scriptCommands),
  };
}

/** The declared dependency a binary comes from: a known CLI's, else one named after it. */
function packageOf(binary: string, declared: ReadonlySet<string>): string | undefined {
  const known = CLIS[binary]?.package;
  if (known !== undefined) return declared.has(known) ? known : undefined;
  return [...declared].find((name) => name === binary || name.endsWith(`/${binary}`));
}

const under = (dir: string, path: string) => dir === '.' || path.startsWith(`${dir}/`);

/** The value of the first of `flags` in `args`, as `--flag value` or `--flag=value`. */
function flagValue(
  args: readonly string[],
  flags: readonly string[],
): string | undefined {
  for (const [i, arg] of args.entries()) {
    if (flags.includes(arg)) return args[i + 1];
    const flag = flags.find((f) => arg.startsWith(`${f}=`));
    if (flag !== undefined) return arg.slice(flag.length + 1);
  }
  return undefined;
}

/** What one command of one package.json loads: entry files, and dependencies by name. */
function commandLoads(
  manifest: Manifest,
  { binary, args }: Command,
  tracked: readonly string[],
): { entries: string[]; dependencies: string[] } {
  const name = packageOf(binary, manifest.declared);
  if (name === undefined) return { entries: [], dependencies: [] };
  const cli = CLIS[binary];
  const configs = CONFIG_EXTENSIONS.map((ext) =>
    posix.join(manifest.dir, `${binary}.config${ext}`),
  );
  const reads = cli?.reads;
  const dir =
    reads && posix.join(manifest.dir, flagValue(args, reads.flags) ?? reads.otherwise);
  return {
    entries: tracked.filter(
      (file) =>
        configs.includes(file) ||
        (dir !== undefined && under(dir, file) && CODE.test(file)),
    ),
    dependencies: [name, ...(cli?.loads ?? []).filter((d) => manifest.declared.has(d))],
  };
}

/** `from '…'`, `import '…'`, `import('…')`, `require('…')`: every specifier a source names. */
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"\n]+)['"]/g;

function importSpecifiers(source: string): string[] {
  return [...source.matchAll(SPECIFIER)].map((m) => m[1]!);
}

/** The package a bare specifier names: `@scope/name` or `name`, never a subpath. */
const packageName = (specifier: string) =>
  specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');

/** The tracked file a relative specifier resolves to, as a bundler would. */
function resolveRelative(
  from: string,
  specifier: string,
  tracked: ReadonlySet<string>,
): string | undefined {
  const base = posix.join(posix.dirname(from), specifier);
  const stem = base.replace(/\.[cm]?jsx?$/, '');
  const candidates = [
    base,
    ...EXTENSIONS.map((ext) => `${stem}${ext}`),
    ...EXTENSIONS.map((ext) => posix.join(base, `index${ext}`)),
  ];
  return candidates.find((candidate) => tracked.has(candidate));
}

/** The entries, everything they import relatively, and the packages those files name. */
function closure(
  entries: readonly string[],
  tracked: ReadonlySet<string>,
  read: ReadTracked,
): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [...entries];
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (files.has(file)) continue;
    files.add(file);
    if (JSX.test(file)) packages.add('react');
    for (const specifier of importSpecifiers(read(file) ?? '')) {
      if (!specifier.startsWith('.')) packages.add(packageName(specifier));
      else {
        const target = resolveRelative(file, specifier, tracked);
        if (target !== undefined) queue.push(target);
      }
    }
  }
  return { files, packages };
}

/** What one package.json's scripts load, entry files and their imports included. */
function manifestLoads(
  manifest: Manifest,
  tracked: readonly string[],
  trackedSet: ReadonlySet<string>,
  read: ReadTracked,
): { files: string[]; dependencies: string[] } {
  const loads = manifest.commands.map((c) => commandLoads(manifest, c, tracked));
  const reached = closure(
    loads.flatMap((l) => l.entries),
    trackedSet,
    read,
  );
  const dependencies = [
    ...loads.flatMap((l) => l.dependencies),
    ...[...reached.packages].filter((p) => manifest.declared.has(p)),
  ];
  return {
    files: [...reached.files],
    dependencies: dependencies.map((name) => `${manifest.path}:${name}`),
  };
}

/** `script_location = …` in an alembic.ini, with `%(here)s` as the ini's directory. */
const SCRIPT_LOCATION = /^\s*script_location\s*[=:]\s*(\S+)\s*$/m;

/** The `env.py` and `versions/*.py` an alembic.ini's `script_location` makes Alembic load. */
function alembicLoads(
  ini: string,
  tracked: readonly string[],
  read: ReadTracked,
): string[] {
  const location = SCRIPT_LOCATION.exec(read(ini) ?? '')?.[1];
  // `package:dir` names a directory inside an installed package: no tracked path.
  if (location === undefined || /^[\w.]+:/.test(location)) return [];
  const here = posix.dirname(ini);
  const dir = posix.join(here, location.replace(/^%\(here\)s\/?/, ''));
  const versions = posix.join(dir, 'versions');
  return tracked.filter(
    (file) =>
      file === posix.join(dir, 'env.py') ||
      (file.endsWith('.py') && posix.dirname(file) === versions),
  );
}

const named = (file: string, name: string) => posix.basename(file) === name;

/** Everything tracked files say a framework or a CLI loads by convention. */
export function conventionLoads(
  tracked: readonly string[],
  read: ReadTracked,
): ConventionLoads {
  const trackedSet = new Set(tracked);
  const manifests = tracked
    .filter((file) => named(file, 'package.json'))
    .flatMap((file) => readManifest(file, read) ?? []);
  const scripts = manifests.map((m) => manifestLoads(m, tracked, trackedSet, read));
  const alembic = tracked
    .filter((file) => named(file, 'alembic.ini'))
    .flatMap((ini) => alembicLoads(ini, tracked, read));
  return {
    files: new Set([...scripts.flatMap((s) => s.files), ...alembic]),
    dependencies: new Set(scripts.flatMap((s) => s.dependencies)),
  };
}

type Dead = FallowReports['dead'];
type Dependency = Dead['unused_dependencies'][number];

/** fallow's reports without the dead files and unused dependencies a convention loads. */
export function withoutConventionLoads(
  reports: FallowReports,
  loads: ConventionLoads,
): FallowReports {
  if (loads.files.size === 0 && loads.dependencies.size === 0) return reports;
  const { dead } = reports;
  const used = (d: Dependency) => loads.dependencies.has(`${d.path}:${d.package_name}`);
  const keep = (list: readonly Dependency[]) => list.filter((d) => !used(d));
  const unusedFiles = dead.unused_files.filter((f) => !loads.files.has(f.path));
  const dependencies = {
    unused_dependencies: keep(dead.unused_dependencies),
    unused_dev_dependencies: keep(dead.unused_dev_dependencies),
    unused_optional_dependencies: keep(dead.unused_optional_dependencies),
  };
  return {
    ...reports,
    dead: {
      ...dead,
      ...dependencies,
      unused_files: unusedFiles,
      summary: { ...dead.summary, unused_files: unusedFiles.length },
    },
  };
}
