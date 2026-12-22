/**
 * The dead code behind the counts: each file, export, type, dependency and cycle
 * by its path, with the facts that say how much it matters. fallow gives every one
 * the severity `error`, so census reads the source for what tells them apart:
 *
 * - an export its own file still uses is live code with a surplus `export`; one
 *   its own file does not use either is dead code;
 * - a file another file names or imports, or whose whole folder nothing imports, is probably
 *   loaded by name, by a glob or by a framework, and not dead at all.
 *
 * Facts only, read from text and so approximate. What they come to is the page's.
 */
import type { DeadCode } from '../measurement.ts';
import { deadDefinitions, deadModules, type PythonReports } from './python-health.ts';

interface UnusedExport {
  path: string;
  export_name: string;
  line: number;
  is_re_export?: boolean;
}

/** What this reads of fallow's `dead-code` report. */
export interface DeadReport {
  unused_files: readonly { path: string }[];
  unused_exports: readonly UnusedExport[];
  unused_types: readonly UnusedExport[];
  unlisted_dependencies: readonly {
    package_name: string;
    imported_from: readonly { path: string; line: number }[];
  }[];
  circular_dependencies: readonly { files: readonly string[] }[];
}

/** The checkout: its tracked paths, and a tracked file's text. */
export interface Sources {
  tracked: readonly string[];
  read: (path: string) => string | undefined;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const COMMENTS = /\/\*[\s\S]*?\*\/|(?<![:\\])\/\/.*$/gm;
/** `export { a, b }`, with or without a `from`: it names an export and does not use it. */
const EXPORT_LIST = /\bexport\s+(?:type\s+)?\{[^}]*\}/g;

/** Whether a file's own code uses `name` past the line that declares it. */
export function usesOwn(text: string, name: string): boolean {
  const code = text.replace(COMMENTS, '').replace(EXPORT_LIST, '');
  const uses = code.match(new RegExp(`(?<![\\w$])${escaped(name)}(?![\\w$])`, 'g'));
  return (uses?.length ?? 0) > 1;
}

function exportItem({ read }: Sources) {
  return ({ path, export_name: name, line, is_re_export }: UnusedExport) => {
    if (is_re_export) return { path, name, line, reExport: true };
    const text = read(path);
    // A default export is declared under another name, or none.
    return name === 'default' || text === undefined
      ? { path, name, line }
      : { path, name, line, usedInFile: usesOwn(text, name) };
  };
}

const TEXT = /\.(?:[cm]?[jt]sx?|jsonc?|ya?ml|toml|md|mdx|css|html|sh|py)$/;
/** Census's own output lists these very paths, and a lockfile names packages. */
const NOT_A_SOURCE =
  /(?:^|\/)(?:measurement|history|discovery|package-lock)\.json$|-lock\./;

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
const extensionOf = (path: string) => /\.[^./]+$/.exec(path)?.[0] ?? '';
const groupOf = (path: string) => `${folderOf(path)}*${extensionOf(path)}`;

/** How another file would name it: its base name, with its folder for an `index`. */
function spelling(path: string): string {
  const parts = path.split('/');
  return /^index\./.test(parts.at(-1)!) ? parts.slice(-2).join('/') : parts.at(-1)!;
}

/** The folders, by extension, where every one of two files or more is unused. */
function unusedFolders(unused: readonly string[], tracked: readonly string[]) {
  const dead = new Set(unused);
  return new Set(
    [...new Set(unused.map(groupOf))].filter((group) => {
      const files = tracked.filter((path) => groupOf(path) === group);
      return files.length > 1 && files.every((file) => dead.has(file));
    }),
  );
}

/** How a file's text names an unused one: by importing it, or by its file name. */
function namings(path: string) {
  const name = spelling(path);
  const stem = escaped(name.slice(0, name.length - extensionOf(name).length));
  return {
    imports: new RegExp(
      `\\b(?:from|import|require)\\b[^'"\\n]*['"][^'"\\n]*/${stem}(?:\\.\\w+)?['"]`,
    ),
    names: new RegExp(`(?<![\\w-])${escaped(name)}(?!\\w)`),
  };
}

/**
 * The first tracked file that names each unused one, itself aside. One that imports
 * it wins over one that only spells its name: the importer is unused as well, or
 * fallow would have followed it, so the two are one finding.
 */
function namers(
  unused: readonly string[],
  { tracked, read }: Sources,
): Map<string, string> {
  const left = new Map(unused.map((path) => [path, namings(path)]));
  const found = new Map<string, string>();
  for (const source of tracked) {
    if (left.size === 0) break;
    if (!TEXT.test(source) || NOT_A_SOURCE.test(source)) continue;
    const text = read(source) ?? '';
    for (const [path, { imports, names }] of left) {
      if (path === source) continue;
      if (imports.test(text)) {
        found.set(path, source);
        left.delete(path);
      } else if (!found.has(path) && names.test(text)) found.set(path, source);
    }
  }
  return found;
}

function fileItems(unused: readonly string[], sources: Sources): DeadCode['files'] {
  const folders = unusedFolders(unused, sources.tracked);
  const named = namers(unused, sources);
  return unused.map((path) => {
    const namedIn = named.get(path);
    return {
      path,
      ...(folders.has(groupOf(path)) ? { wholeFolder: true } : {}),
      ...(namedIn === undefined ? {} : { namedIn }),
    };
  });
}

const NO_REPORT: DeadReport = {
  unused_files: [],
  unused_exports: [],
  unused_types: [],
  unlisted_dependencies: [],
  circular_dependencies: [],
};

/** The dead code of a repository, fallow's and the Python tools' together. */
export function deadCode(
  fallow: DeadReport | undefined,
  python: PythonReports | undefined,
  sources: Sources,
): DeadCode {
  const dead = fallow ?? NO_REPORT;
  const files = [
    ...dead.unused_files.map((f) => f.path),
    ...(python === undefined ? [] : deadModules(python)),
  ];
  // vulture calls a name unused only where nothing uses it, its own file included.
  const definitions = python === undefined ? [] : deadDefinitions(python);
  return {
    files: fileItems(files, sources),
    exports: [
      ...dead.unused_exports.map(exportItem(sources)),
      ...definitions.map(({ path, name, line }) => ({
        path,
        name,
        line,
        usedInFile: false,
      })),
    ],
    types: dead.unused_types.map(exportItem(sources)),
    unlistedDeps: dead.unlisted_dependencies.map((d) => ({
      name: d.package_name,
      importedFrom: d.imported_from.map(({ path, line }) => ({ path, line })),
    })),
    cycles: dead.circular_dependencies.map((c) => ({ files: [...c.files] })),
  };
}
