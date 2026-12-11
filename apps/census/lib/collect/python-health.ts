/**
 * The Health dimension of a Python workspace, read from three tools census:measure
 * runs pinned through uvx (lib/stages.ts, `pythonToolInvocation`): radon 6.0.1
 * (`mi --json`, maintainability per file; `cc --json`, each file's functions and
 * classes), complexipy 9.0.0 (`--output-format json`, cognitive complexity per
 * function) and vulture 2.16 (unused names; it prints text, never JSON). fallow
 * reads only JavaScript and TypeScript, so these give a Python workspace the
 * figures fallow gives the rest, in the same shapes: the app needs no Python view.
 *
 * - Over the ceiling: a function complexipy scores over 20, as the complexity
 *   gate counts cognitive complexity.
 * - Dead export: a function or class vulture reports unused. vulture rates every
 *   one of those at 60 % confidence, its default, and only an import (90 %) or an
 *   argument or unreachable line (100 %) higher, so a confidence floor above 60
 *   would count none; every one it reports is counted, and no import.
 * - Dead file: a module whose every top-level name vulture reports unused, its
 *   functions and classes (radon's) and its module-level assignments, with at
 *   least one function or class. A routes module whose handlers vulture calls
 *   unused stays alive while its `app = FastAPI()` is used.
 * - No score, grade, refactor target or penalty: fallow's 0–100 has no Python
 *   equivalent. No CRAP either: it needs coverage, and level 1 runs no test.
 *
 * Each tool reads the absolute paths of the tracked `.py` files (`pythonFiles`),
 * from a scratch directory, so every path here is read back relative to the root.
 */
import type { HealthReports } from '../gaps.ts';
import type { RepositoryHealth, Workspace } from '../measurement.ts';
import { holds } from '../workspace-path.ts';

/** The directories a Python tool never reads: environments, build output and generated migrations. */
export const PYTHON_EXCLUDED = [
  '.venv',
  'venv',
  'build',
  'dist',
  'node_modules',
  'migrations',
] as const;

/** The cognitive complexity a function may reach (`scripts/complexity-gate.mjs`). */
const CEILING = 20;

/**
 * The repo-relative files the Python tools read: every tracked `.py` file a
 * Python workspace holds, none under an excluded directory. Read from git's list,
 * never by walking the checkout, so an untracked virtualenv is never reached.
 */
export function pythonFiles(
  tracked: readonly string[],
  workspacePaths: readonly string[],
): string[] {
  const excluded = new Set<string>(PYTHON_EXCLUDED);
  return tracked.filter(
    (file) =>
      file.endsWith('.py') &&
      workspacePaths.some((ws) => holds(ws, file)) &&
      !file.split('/').some((segment) => excluded.has(segment)),
  );
}

/** What the three tools printed, as census:measure captured it, paths absolute. */
export interface PythonOutputs {
  /** `radon mi --json`. */
  mi: string;
  /** `radon cc --json`. */
  cc: string;
  /** `complexipy --output-format json`'s output file. */
  complexity: string;
  /** vulture's stdout. */
  vulture: string;
}

/** One name vulture reports unused. */
export interface Unused {
  path: string;
  line: number;
  kind: string;
  name: string;
  confidence: number;
}

/** The three tools' reports, every path repo-relative. */
export interface PythonReports {
  /** Radon's maintainability index per file it could parse, to one decimal. */
  maintainability: ReadonlyMap<string, number>;
  /** Each file's top-level functions and classes, in radon's order. */
  definitions: ReadonlyMap<string, readonly string[]>;
  /** complexipy's functions, a method named `Class.method`. */
  functions: readonly { path: string; name: string; line: number; cognitive: number }[];
  /** Every name vulture reports unused. */
  unused: readonly Unused[];
  /** Each file's module-level assignment targets. */
  assigned: ReadonlyMap<string, readonly string[]>;
}

/** The reports of a run with no Python file to read. */
export const NO_PYTHON: PythonReports = {
  maintainability: new Map(),
  definitions: new Map(),
  functions: [],
  unused: [],
  assigned: new Map(),
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A path a tool printed, relative to the root it was handed under. */
const relativeTo = (root: string) => (path: string) =>
  path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;

/** `path:line: unused <kind> '<name>' (<n>% confidence…)`, vulture's line for an unused name. */
const VULTURE_LINE = /^(.+?):(\d+): unused (\w+) '([^']+)' \((\d+)% confidence/;

/** Every unused name vulture printed; its unreachable-code and condition lines name none. */
export function vultureFindings(text: string, root: string): Unused[] {
  const local = relativeTo(root);
  return text.split('\n').flatMap((line) => {
    const match = VULTURE_LINE.exec(line);
    if (!match) return [];
    const [, path, at, kind, name, confidence] = match as unknown as string[];
    return [
      {
        path: local(path!),
        line: Number(at),
        kind: kind!,
        name: name!,
        confidence: Number(confidence),
      },
    ];
  });
}

/** A module-level `name =` or `name: T =`, never `==`, an augmented or an unpacking one. */
const ASSIGNMENT = /^([A-Za-z_]\w*)\s*(?::[^=]*)?=(?!=)/;

/** The names a module's top level assigns, read from its source. */
export function moduleAssignments(source: string): string[] {
  return source.split('\n').flatMap((line) => {
    const match = ASSIGNMENT.exec(line);
    return match ? [match[1]!] : [];
  });
}

type RadonBlock = { type: string; name: string };
/** A file radon could not parse is `{ error }` in place of its result. */
type RadonFile<T> = T | { error: string };
const parsed = <T>(value: RadonFile<T>): value is T =>
  !(typeof value === 'object' && value !== null && 'error' in value);

type Complexipy = {
  path: string;
  function_name: string;
  line_start: number;
  complexity: number;
};

/** The three tools' output as census reads it, every path relative to `root`. */
export function readPythonReports(
  outputs: PythonOutputs,
  root: string,
  sources: ReadonlyMap<string, string>,
): PythonReports {
  const local = relativeTo(root);
  const mi = JSON.parse(outputs.mi) as Record<string, RadonFile<{ mi: number }>>;
  const cc = JSON.parse(outputs.cc) as Record<string, RadonFile<RadonBlock[]>>;
  const functions = JSON.parse(outputs.complexity) as Complexipy[];
  return {
    maintainability: new Map(
      Object.entries(mi).flatMap(([path, file]) =>
        parsed(file) ? [[local(path), round1(file.mi)] as const] : [],
      ),
    ),
    definitions: new Map(
      Object.entries(cc).flatMap(([path, blocks]) =>
        parsed(blocks)
          ? [
              [
                local(path),
                blocks.filter((b) => b.type !== 'method').map((b) => b.name),
              ] as const,
            ]
          : [],
      ),
    ),
    functions: functions.map((f) => ({
      path: local(f.path),
      name: f.function_name.replaceAll('::', '.'),
      line: f.line_start,
      cognitive: f.complexity,
    })),
    unused: vultureFindings(outputs.vulture, root),
    assigned: new Map(
      [...sources].map(([path, text]) => [path, moduleAssignments(text)]),
    ),
  };
}

/** The functions and classes vulture reports unused: the Python dead exports. */
const deadDefinitions = (reports: PythonReports) =>
  reports.unused.filter((u) => u.kind === 'function' || u.kind === 'class');

/** The modules every top-level name of which vulture reports unused, by path. */
function deadModules(reports: PythonReports): string[] {
  const unused = new Set(reports.unused.map((u) => `${u.path}:${u.name}`));
  return [...reports.definitions]
    .filter(([path, definitions]) => {
      const names = [...definitions, ...(reports.assigned.get(path) ?? [])];
      return (
        definitions.length > 0 && names.every((name) => unused.has(`${path}:${name}`))
      );
    })
    .map(([path]) => path)
    .sort();
}

const overCeiling = (reports: PythonReports) =>
  reports.functions.filter((f) => f.cognitive > CEILING);

/** The lists the audit gap kinds read (lib/gaps.ts), built from the Python reports. */
export function pythonHealthReports(reports: PythonReports): HealthReports {
  return {
    complexity: { findings: overCeiling(reports) },
    dead: {
      unused_files: deadModules(reports).map((path) => ({ path })),
      unused_dependencies: [],
      unused_dev_dependencies: [],
      unused_optional_dependencies: [],
      circular_dependencies: [],
    },
    dupesMild: { clone_groups: [] },
  };
}

/**
 * What the audit kinds read in a repository of either language or both: fallow's
 * lists with the Python findings after them, either alone when the other did not
 * run, and empty lists with neither.
 */
export function withPythonFindings(
  fallow: HealthReports | undefined,
  reports: PythonReports | undefined,
): HealthReports {
  if (reports === undefined) return fallow ?? pythonHealthReports(NO_PYTHON);
  const python = pythonHealthReports(reports);
  if (fallow === undefined) return python;
  return {
    complexity: {
      findings: [...fallow.complexity.findings, ...python.complexity.findings],
    },
    dead: {
      ...fallow.dead,
      unused_files: [...fallow.dead.unused_files, ...python.dead.unused_files],
    },
    dupesMild: fallow.dupesMild,
  };
}

/** A Python workspace's Health value: what falls under its path, with no score. */
export function pythonWorkspaceHealth(
  reports: PythonReports,
  workspace: Pick<Workspace, 'name' | 'path'>,
): Workspace['dimensions']['health'] {
  const under = (paths: readonly string[]) =>
    paths.filter((path) => holds(workspace.path, path)).length;
  if (under([...reports.maintainability.keys()]) === 0) {
    return {
      dimension: 'health',
      state: 'not-applicable',
      reason: 'No Python source to read',
    };
  }
  return {
    dimension: 'health',
    state: 'measured',
    overCeiling: under(overCeiling(reports).map((f) => f.path)),
    deadFiles: under(deadModules(reports)),
    deadExports: under(deadDefinitions(reports).map((u) => u.path)),
    refactorTargets: 0,
    penalties: [],
  };
}

/** Workspace-relative maintainability per file, for `codeValue`; no CRAP, nothing untested. */
export function pythonFileFacts(reports: PythonReports, workspacePath: string) {
  const prefix = workspacePath === '.' ? '' : `${workspacePath}/`;
  const scores = new Map(
    [...reports.maintainability]
      .filter(([path]) => path.startsWith(prefix))
      .map(([path, maintainability]) => [path.slice(prefix.length), { maintainability }]),
  );
  return { scores, untested: new Set<string>() };
}

/** The dead code the Python reports hold, against every file and top-level definition read. */
function pythonDead(reports: PythonReports) {
  return {
    files: deadModules(reports).length,
    exports: deadDefinitions(reports).length,
    totalFiles: reports.maintainability.size,
    totalExports: [...reports.definitions.values()].reduce((sum, d) => sum + d.length, 0),
  };
}

/** A Python-only repository's Health block: its dead code, and nothing fallow alone measures. */
export function pythonRepositoryHealth(reports: PythonReports): RepositoryHealth {
  return { penalties: [], dead: pythonDead(reports), hotspots: [], refactorTargets: [] };
}

/**
 * The repository's Health block: fallow's, its score kept, with the Python dead
 * code added in a mixed repository; the Python tools' alone in a Python-only one.
 */
export function withPythonHealth(
  fallow: RepositoryHealth | undefined,
  reports: PythonReports | undefined,
): RepositoryHealth {
  if (fallow === undefined) return pythonRepositoryHealth(reports ?? NO_PYTHON);
  if (reports === undefined) return fallow;
  const python = pythonDead(reports);
  const { dead } = fallow;
  // A total fallow did not record stays unrecorded: a share of it would mislead.
  return {
    ...fallow,
    dead: {
      ...dead,
      files: dead.files + python.files,
      exports: dead.exports + python.exports,
      ...(dead.totalFiles === undefined
        ? {}
        : { totalFiles: dead.totalFiles + python.totalFiles }),
      ...(dead.totalExports === undefined
        ? {}
        : { totalExports: dead.totalExports + python.totalExports }),
    },
  };
}
