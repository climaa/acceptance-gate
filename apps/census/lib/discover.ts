/**
 * Discovery: what census reads about a repository it does not own, from its
 * files alone, before measuring it (CONTEXT.md, _Auditing_).
 *
 * Every function here is pure. It is handed the tracked file list (`git
 * ls-files`) and a `read` that returns a tracked file's text, or `null` when
 * there is none; it reads no disk and runs nothing of the repository. The
 * script that feeds it is `scripts/discover.mjs`.
 *
 * Each field has its own function and answers `{ value, missing }`. A field the
 * rules cannot settle is `null` (or `none`) and names why in `missing`, one
 * sentence each, never an error: the repo when origin is not GitHub, the Node
 * version, the package manager, a workspace with no test runner, Storybook,
 * the acceptance suite and an unresolvable scaffolding alias. A workspace with
 * no framework, or a repository with no monorepo tool, is an answer and not a
 * gap: neither is something an audit's level needs. Nor are Node and the package
 * manager in a repository with no JavaScript or TypeScript: they are `null` there
 * by nature, and not missing.
 *
 * Three languages are read: JavaScript and TypeScript beside a package.json, and
 * Python beside a pyproject.toml, setup.py or setup.cfg. A repository holding
 * both, a Python backend beside a TypeScript frontend, lists the workspaces of
 * each. TOML is parsed, never matched; setup.py and setup.cfg are read no further
 * than their existence and setup.cfg's name.
 */
import { posix } from 'node:path';
import { parse as parseToml } from 'smol-toml';
import { z } from 'zod';

import { code as withoutComments, measuresCoverage } from './collect/code.ts';

/** The repository as `git ls-files` lists it, and a reader for one tracked file. */
export interface DiscoveryInput {
  readonly files: readonly string[];
  read(path: string): string | null;
}

const missingSchema = z.strictObject({
  field: z.string().min(1),
  why: z.string().min(1),
});
export type Missing = z.infer<typeof missingSchema>;

/** What one field's rules settled, and what they could not. */
export interface Settled<T> {
  value: T;
  missing: Missing[];
}

const LANGUAGES = ['ts', 'js', 'py'] as const;
type Language = (typeof LANGUAGES)[number];
type JsLanguage = Exclude<Language, 'py'>;

const workspaceSchema = z.strictObject({
  name: z.string().min(1),
  /** Repo-relative; `.` for a single package. */
  path: z.string().min(1),
  language: z.enum(LANGUAGES),
  category: z.enum(['apps', 'packages', 'scripts']),
  framework: z.enum([
    'next',
    'expo',
    'vite',
    'cra',
    'remix',
    'express',
    'fastapi',
    'django',
    'flask',
    'none',
  ]),
  router: z.enum(['app', 'pages', 'none']),
});
export type DiscoveredWorkspace = z.infer<typeof workspaceSchema>;

const testsSchema = z.strictObject({
  workspace: z.string().min(1),
  runner: z.enum(['vitest', 'jest', 'mocha', 'pytest', 'unittest', 'none']),
  config: z.string().min(1).nullable(),
  coverage: z.boolean(),
});
export type DiscoveredTests = z.infer<typeof testsSchema>;

const acceptanceSchema = z.strictObject({
  kind: z.enum(['gherkin', 'playwright', 'cypress', 'none']),
  specs: z.number().int().nonnegative(),
  paths: z.array(z.string().min(1)),
});
export type DiscoveredAcceptance = z.infer<typeof acceptanceSchema>;

const scaffoldSchema = z.strictObject({
  generator: z.literal('shadcn'),
  from: z.string().min(1),
  path: z.string().min(1),
});
export type Scaffold = z.infer<typeof scaffoldSchema>;

const nodeSchema = z.strictObject({
  version: z.string().min(1),
  from: z.enum(['.nvmrc', '.node-version', 'engines']),
});
const packageManagerSchema = z.strictObject({
  name: z.enum(['pnpm', 'yarn', 'npm', 'bun']),
  from: z.enum(['packageManager', 'lockfile']),
});
const monorepoSchema = z.strictObject({
  tool: z.enum(['turbo', 'nx', 'none']),
  workspaces: z.enum(['pnpm-workspace.yaml', 'package.json', 'pyproject.toml', 'none']),
});

/**
 * A `discovery.json` written before Python was read: one `language`, no
 * `languages` and no workspace `language`. Every one of its workspaces is
 * JavaScript or TypeScript, so it is read as the file it would be now.
 */
function upgraded(value: unknown): unknown {
  if (!isObject(value) || 'languages' in value) return value;
  const { language } = value;
  if (language !== 'ts' && language !== 'js') return value;
  const workspaces = Array.isArray(value.workspaces)
    ? value.workspaces.map((ws: unknown) =>
        isObject(ws) && !('language' in ws) ? { ...ws, language } : ws,
      )
    : value.workspaces;
  return { ...value, languages: [language], workspaces };
}

const discoveryShape = z.strictObject({
  schema: z.literal(1),
  repo: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/, 'expected owner/name')
    .nullable(),
  commit: z.string().regex(/^[0-9a-f]{40}$/, 'expected a 40-hex commit'),
  /** JavaScript or TypeScript first, then Python. */
  languages: z.array(z.enum(LANGUAGES)).min(1),
  /** Kept one release for readers before `languages`: its JavaScript or TypeScript, or `null`. */
  language: z.enum(['ts', 'js']).nullable(),
  node: nodeSchema.nullable(),
  packageManager: packageManagerSchema.nullable(),
  monorepo: monorepoSchema,
  workspaces: z.array(workspaceSchema).min(1),
  tests: z.array(testsSchema),
  storybook: z
    .strictObject({ workspace: z.string().min(1), version: z.string().min(1) })
    .nullable(),
  acceptance: acceptanceSchema,
  scaffolding: z.array(scaffoldSchema),
  missing: z.array(missingSchema),
});
export const discoverySchema = z.preprocess(upgraded, discoveryShape);
export type Discovery = z.infer<typeof discoveryShape>;
type NodeVersion = z.infer<typeof nodeSchema>;
type PackageManager = z.infer<typeof packageManagerSchema>;
type Monorepo = z.infer<typeof monorepoSchema>;
type Storybook = Discovery['storybook'];

/** Why a repository is not measured at all: only JavaScript, TypeScript and Python are. */
export interface OutOfScope {
  outOfScope: string;
}

type Manifest = {
  name?: unknown;
  packageManager?: unknown;
  engines?: { node?: unknown };
  workspaces?: unknown;
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, unknown>;
  scripts?: Record<string, unknown>;
  jest?: unknown;
};

const settled = <T>(value: T, ...missing: Missing[]): Settled<T> => ({ value, missing });
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A repo-relative path inside `dir`, where `.` is the root. */
const inside = (dir: string, file: string) => (dir === '.' ? file : `${dir}/${file}`);
/** The tracked files under `dir`, repo-relative. */
const filesUnder = (input: DiscoveryInput, dir: string) =>
  dir === '.' ? input.files : input.files.filter((f) => f.startsWith(`${dir}/`));

/** JSON with comments and trailing commas, as tsconfig.json is written; `null` when it is not even that. */
function parseJsonc(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(withoutComments(text).replace(/,(\s*[}\]])/g, '$1'));
  } catch {
    return null;
  }
}

/** A tracked JSON object, or `null` when it is absent, unreadable or not an object. */
function readObject(input: DiscoveryInput, path: string): Record<string, unknown> | null {
  const value = parseJsonc(input.read(path));
  return isObject(value) ? value : null;
}

const manifestOf = (input: DiscoveryInput, dir: string): Manifest | null =>
  readObject(input, inside(dir, 'package.json'));

/** Every package a manifest names, runtime and dev, with its declared range. */
function dependencies(manifest: Manifest | null): Record<string, string> {
  const named = { ...manifest?.dependencies, ...manifest?.devDependencies };
  return Object.fromEntries(
    Object.entries(named).filter(
      (pair): pair is [string, string] => typeof pair[1] === 'string',
    ),
  );
}

// ─── language ──────────────────────────────────────────────────────────────

const TS = /\.(ts|tsx|mts|cts)$/;
const JS = /\.(js|jsx|mjs|cjs)$/;
const PY = /\.py$/;
const PY_MANIFESTS: readonly string[] = ['pyproject.toml', 'setup.py', 'setup.cfg'];

const outsideNodeModules = (file: string) => !file.includes('node_modules/');
/** Whether `file` is a package.json census reads, not a dependency's. */
const isPackageJson = (file: string) =>
  posix.basename(file) === 'package.json' && outsideNodeModules(file);
/** Whether `file` is a Python project manifest census reads. */
const isPythonManifest = (file: string) =>
  PY_MANIFESTS.includes(posix.basename(file)) && outsideNodeModules(file);

/** `ts` when TypeScript is among `files`, else `js` when JavaScript is; otherwise `null`. */
function scriptLanguage(files: readonly string[]): JsLanguage | null {
  if (files.some((f) => TS.test(f))) return 'ts';
  if (files.some((f) => JS.test(f))) return 'js';
  return null;
}

/** The repository's JavaScript or TypeScript: a tracked package.json, at the root or below it, and a script file. */
function jsLanguageOf(input: DiscoveryInput): JsLanguage | null {
  return input.files.some(isPackageJson) ? scriptLanguage(input.files) : null;
}

/** Whether Python is measured: a tracked `.py` file and a tracked Python manifest. */
function hasPython(input: DiscoveryInput): boolean {
  return input.files.some((f) => PY.test(f)) && input.files.some(isPythonManifest);
}

/** JavaScript or TypeScript first, then Python; out of scope with none of the three. */
export function languagesOf(input: DiscoveryInput): Settled<Language[]> | OutOfScope {
  const js = jsLanguageOf(input);
  const languages: Language[] = [
    ...(js ? [js] : []),
    ...(hasPython(input) ? ['py' as const] : []),
  ];
  if (languages.length > 0) return settled(languages);
  return {
    outOfScope:
      'No JavaScript or TypeScript beside a package.json, and no Python beside a pyproject.toml, setup.py or setup.cfg: only JavaScript, TypeScript and Python repositories are measured',
  };
}

// ─── repo ──────────────────────────────────────────────────────────────────

/** `owner/name` from a GitHub remote URL, https or ssh; `null` for any other host. */
export function githubRepo(url: string | null): string | null {
  const match =
    /^(?:https:\/\/|ssh:\/\/git@|git@)github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      url?.trim() ?? '',
    );
  return match ? `${match[1]}/${match[2]}` : null;
}

/** The caller's `owner/name`, or why there is none. */
export function repoOf(repo: string | null): Settled<string | null> {
  if (repo !== null) return settled(repo);
  return settled(null, {
    field: 'repo',
    why: 'The origin remote is not a GitHub repository',
  });
}

// ─── node ──────────────────────────────────────────────────────────────────

/** `.nvmrc`, else `.node-version`, else the root `engines.node`. */
export function nodeOf(input: DiscoveryInput): Settled<NodeVersion | null> {
  for (const from of ['.nvmrc', '.node-version'] as const) {
    const version = input.read(from)?.trim();
    if (version) return settled({ version, from });
  }
  const engines = manifestOf(input, '.')?.engines?.node;
  if (typeof engines === 'string' && engines.trim())
    return settled({ version: engines.trim(), from: 'engines' });
  return settled(null, {
    field: 'node',
    why: 'No .nvmrc, .node-version or engines.node',
  });
}

// ─── packageManager ────────────────────────────────────────────────────────

const MANAGERS = ['pnpm', 'yarn', 'npm', 'bun'] as const;
type ManagerName = (typeof MANAGERS)[number];
const LOCKFILES: Record<string, ManagerName> = {
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'package-lock.json': 'npm',
  'bun.lock': 'bun',
  'bun.lockb': 'bun',
};

/** The root `packageManager` field's name, when it is one of the four. */
function declaredManager(input: DiscoveryInput): ManagerName | null {
  const field = manifestOf(input, '.')?.packageManager;
  const name = typeof field === 'string' ? field.split('@')[0] : '';
  return MANAGERS.find((m) => m === name) ?? null;
}

/** The root `packageManager` field, else the one root lockfile. */
export function packageManagerOf(input: DiscoveryInput): Settled<PackageManager | null> {
  const declared = declaredManager(input);
  if (declared) return settled({ name: declared, from: 'packageManager' });
  const locks = input.files.filter((f) => f in LOCKFILES);
  const names = [...new Set(locks.map((f) => LOCKFILES[f]!))];
  if (names.length === 1) return settled({ name: names[0]!, from: 'lockfile' });
  const why =
    names.length === 0
      ? 'No packageManager field and no lockfile'
      : `No packageManager field and ${locks.length} lockfiles: ${locks.join(', ')}`;
  return settled(null, { field: 'packageManager', why });
}

// ─── monorepo and workspaces ───────────────────────────────────────────────

/** A quoted or plain YAML scalar, its trailing comment dropped. */
function yamlScalar(raw: string): string {
  const quoted = /^(['"])(.*)\1/.exec(raw);
  if (quoted) return quoted[2]!;
  return raw.replace(/\s+#.*$/, '').trim();
}

/**
 * The `packages:` list of a pnpm-workspace.yaml, read as the small subset it
 * needs (a block list of strings) rather than with a YAML parser: no new
 * dependency for one key. `null` when the key is absent or holds no item.
 */
export function pnpmWorkspacePackages(text: string | null): string[] | null {
  const lines = (text ?? '').split('\n');
  const start = lines.findIndex((line) => /^packages\s*:\s*(#.*)?$/.test(line));
  if (start === -1) return null;
  const globs: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    const item = /^\s*-\s+(.+)$/.exec(line);
    if (!item) break;
    globs.push(yamlScalar(item[1]!.trim()));
  }
  return globs.length > 0 ? globs : null;
}

/** package.json `workspaces`, as an array or as `{ packages }`. */
function manifestWorkspaces(manifest: Manifest | null): string[] | null {
  const field = manifest?.workspaces;
  const list = isObject(field) ? field.packages : field;
  if (!Array.isArray(list)) return null;
  const globs = list.filter((g): g is string => typeof g === 'string');
  return globs.length > 0 ? globs : null;
}

/** A workspace glob as a pattern over directories: `*` within one segment, a `**` segment at any depth. */
function globPattern(glob: string): RegExp {
  const escape = (text: string) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  const source = glob
    .replace(/^\.\//, '')
    .replace(/\/+$/, '')
    .split('/')
    .map((segment) =>
      segment === '**' ? '.*' : segment.split('*').map(escape).join('[^/]*'),
    )
    .join('/');
  return new RegExp(`^${source}$`);
}

/** The `dirs` the globs (and none of their `!` negations) name, sorted. */
function dirsMatching(globs: readonly string[], dirs: readonly string[]): string[] {
  const include = globs.filter((g) => !g.startsWith('!')).map(globPattern);
  const exclude = globs
    .filter((g) => g.startsWith('!'))
    .map((g) => globPattern(g.slice(1)));
  return dirs
    .filter(
      (dir) => include.some((p) => p.test(dir)) && !exclude.some((p) => p.test(dir)),
    )
    .sort();
}

/** The directories holding a tracked package.json that the globs (and none of their `!` negations) name. */
export function expandWorkspaces(
  globs: readonly string[],
  files: readonly string[],
): string[] {
  const dirs = files
    .filter((f) => f.endsWith('/package.json') && outsideNodeModules(f))
    .map((f) => posix.dirname(f));
  return dirsMatching(globs, dirs);
}

type WorkspaceList = { source: Monorepo['workspaces']; dirs: string[] };

/**
 * Where the JavaScript workspace list comes from, and the directories it names.
 * With no list, the root is the one package; with no root package.json either,
 * as beside a Python backend, each shallowest directory holding one is.
 */
function workspaceDirs(input: DiscoveryInput): WorkspaceList {
  const pnpm = pnpmWorkspacePackages(input.read('pnpm-workspace.yaml'));
  if (pnpm)
    return { source: 'pnpm-workspace.yaml', dirs: expandWorkspaces(pnpm, input.files) };
  const declared = manifestWorkspaces(manifestOf(input, '.'));
  if (declared)
    return { source: 'package.json', dirs: expandWorkspaces(declared, input.files) };
  if (input.files.includes('package.json')) return { source: 'none', dirs: ['.'] };
  return { source: 'none', dirs: roots(input.files.filter(isPackageJson)) };
}

/** `turbo.json` (or `.jsonc`) → turbo, `nx.json` → nx, otherwise none. */
function monorepoTool(files: readonly string[]): Monorepo['tool'] {
  if (files.includes('turbo.json') || files.includes('turbo.jsonc')) return 'turbo';
  if (files.includes('nx.json')) return 'nx';
  return 'none';
}

/** Where the workspace list is declared: the JavaScript one first, else a uv workspace's root pyproject.toml. */
function workspaceSource(input: DiscoveryInput): Monorepo['workspaces'] {
  const js = workspaceDirs(input).source;
  if (js !== 'none' || !hasPython(input)) return js;
  return pythonWorkspaceDirs(input).source;
}

/** The monorepo tool, and where the workspace list is declared. */
export function monorepoOf(input: DiscoveryInput): Settled<Monorepo> {
  return settled({
    tool: monorepoTool(input.files),
    workspaces: workspaceSource(input),
  });
}

type Framework = DiscoveredWorkspace['framework'];

/** The framework a workspace's dependencies name; the most specific wins (Remix over the Vite it builds with). */
export function frameworkOf(deps: Readonly<Record<string, string>>): Framework {
  if ('next' in deps) return 'next';
  // Before vite: an Expo app may list it for its web build, and stays an Expo app.
  if ('expo' in deps) return 'expo';
  if (Object.keys(deps).some((name) => name.startsWith('@remix-run/'))) return 'remix';
  if ('react-scripts' in deps) return 'cra';
  if ('vite' in deps) return 'vite';
  if ('express' in deps) return 'express';
  return 'none';
}

/** A Next workspace's router: a tracked `app/` (or `src/app/`) wins over `pages/`. */
export function routerOf(
  input: DiscoveryInput,
  dir: string,
): DiscoveredWorkspace['router'] {
  const files = filesUnder(input, dir);
  const holds = (sub: string) =>
    files.some(
      (f) =>
        f.startsWith(inside(dir, `${sub}/`)) || f.startsWith(inside(dir, `src/${sub}/`)),
    );
  if (holds('app')) return 'app';
  if (holds('pages')) return 'pages';
  return 'none';
}

/** Under `apps/` or a framework → apps; under `packages/` → packages; otherwise scripts. */
export function categoryOf(
  dir: string,
  framework: DiscoveredWorkspace['framework'],
): DiscoveredWorkspace['category'] {
  if (dir.startsWith('apps/') || framework !== 'none') return 'apps';
  if (dir.startsWith('packages/')) return 'packages';
  return 'scripts';
}

/** A JavaScript workspace; its language is its own files', else the repository's. */
function workspaceAt(
  input: DiscoveryInput,
  dir: string,
  repoLanguage: JsLanguage,
): DiscoveredWorkspace {
  const manifest = manifestOf(input, dir);
  const framework = frameworkOf(dependencies(manifest));
  return {
    name: typeof manifest?.name === 'string' && manifest.name ? manifest.name : dir,
    path: dir,
    language: scriptLanguage(filesUnder(input, dir)) ?? repoLanguage,
    category: categoryOf(dir, framework),
    framework,
    router: framework === 'next' ? routerOf(input, dir) : 'none',
  };
}

/** Every JavaScript workspace the root declares, or the root itself as one package at `.`. */
function jsWorkspaces(input: DiscoveryInput): DiscoveredWorkspace[] {
  const language = jsLanguageOf(input);
  if (language === null) return [];
  const { dirs } = workspaceDirs(input);
  return (dirs.length > 0 ? dirs : ['.']).map((dir) => workspaceAt(input, dir, language));
}

/** Every JavaScript or TypeScript workspace, then every Python one. */
export function workspacesOf(input: DiscoveryInput): Settled<DiscoveredWorkspace[]> {
  const python = hasPython(input) ? pythonWorkspaces(input) : [];
  return settled([...jsWorkspaces(input), ...python]);
}

// ─── python workspaces ─────────────────────────────────────────────────────

type Table = Record<string, unknown>;

/** A tracked TOML file as a table, or `null` when it is absent or not TOML. */
function readToml(input: DiscoveryInput, path: string): Table | null {
  const text = input.read(path);
  if (text === null) return null;
  try {
    return parseToml(text);
  } catch {
    return null;
  }
}

/** The table at `keys` below `table`, or `null` when any step is not one. */
function tableAt(table: Table | null, ...keys: string[]): Table | null {
  let at: unknown = table;
  for (const key of keys) at = isObject(at) ? at[key] : undefined;
  return isObject(at) ? at : null;
}

/** The strings of a TOML array; nothing for anything else. */
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** A PEP 508 requirement's distribution name, normalised as PEP 503 does: `Flask[async]>=2` → `flask`. */
export function requirementName(requirement: string): string | null {
  const name = /^\s*([A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)/.exec(requirement)?.[1];
  return name ? name.toLowerCase().replace(/[-_.]+/g, '-') : null;
}

/** The PEP 508 requirements: `[project]` and its extras, PEP 735 `[dependency-groups]`, uv's dev-dependencies. */
function pythonRequirements(pyproject: Table | null): string[] {
  const project = tableAt(pyproject, 'project');
  return [
    ...strings(project?.dependencies),
    ...Object.values(tableAt(project, 'optional-dependencies') ?? {}).flatMap(strings),
    ...Object.values(tableAt(pyproject, 'dependency-groups') ?? {}).flatMap(strings),
    ...strings(tableAt(pyproject, 'tool', 'uv')?.['dev-dependencies']),
  ];
}

/** The names in Poetry's dependency tables, its groups' included; `python` is the interpreter, not one. */
function poetryNames(pyproject: Table | null): string[] {
  const poetry = tableAt(pyproject, 'tool', 'poetry');
  const groups = Object.keys(tableAt(poetry, 'group') ?? {});
  return [
    tableAt(poetry, 'dependencies'),
    tableAt(poetry, 'dev-dependencies'),
    ...groups.map((group) => tableAt(poetry, 'group', group, 'dependencies')),
  ]
    .flatMap((table) => Object.keys(table ?? {}))
    .filter((name) => name !== 'python');
}

/** Every distribution a pyproject.toml declares, by its normalised name. */
export function pythonDependencies(pyproject: Table | null): Set<string> {
  const named = [...pythonRequirements(pyproject), ...poetryNames(pyproject)];
  return new Set(named.map(requirementName).filter((n): n is string => n !== null));
}

const PY_FRAMEWORKS = ['fastapi', 'django', 'flask'] as const;
/** The web frameworks that make a Python workspace an app; Starlette has no framework value of its own. */
const PY_WEB = [...PY_FRAMEWORKS, 'starlette'];
const PY_APP_DIRS: readonly string[] = ['apps', 'backend', 'server', 'api'];

/** The web framework a Python workspace declares, FastAPI over the Starlette it builds on. */
export function pythonFrameworkOf(deps: ReadonlySet<string>): Framework {
  return PY_FRAMEWORKS.find((name) => deps.has(name)) ?? 'none';
}

/** Under apps/, backend/, server/ or api/, or on a web framework → apps; under scripts/ → scripts; otherwise packages. */
export function pythonCategoryOf(
  dir: string,
  deps: ReadonlySet<string>,
): DiscoveredWorkspace['category'] {
  const top = dir.split('/')[0]!;
  if (PY_APP_DIRS.includes(top) || PY_WEB.some((name) => deps.has(name))) return 'apps';
  if (top === 'scripts') return 'scripts';
  return 'packages';
}

/** `name =` in a setup.cfg's `[metadata]` section, or `null`. */
export function setupCfgName(text: string | null): string | null {
  let section = '';
  for (const line of (text ?? '').split('\n')) {
    const header = /^\s*\[([^\]]+)\]/.exec(line);
    if (header) section = header[1]!.trim();
    const name = /^\s*name\s*=\s*(.+?)\s*$/.exec(line);
    if (section === 'metadata' && name) return name[1]!;
  }
  return null;
}

/** The name pyproject.toml declares (PEP 621, else Poetry), else setup.cfg's, else the directory's. */
function pythonName(input: DiscoveryInput, dir: string, pyproject: Table | null): string {
  const declared = [
    tableAt(pyproject, 'project')?.name,
    tableAt(pyproject, 'tool', 'poetry')?.name,
    setupCfgName(input.read(inside(dir, 'setup.cfg'))),
  ].find((name): name is string => typeof name === 'string' && name.trim() !== '');
  return declared?.trim() ?? posix.basename(dir);
}

/** The directories holding a tracked Python manifest, sorted. */
function pythonManifestDirs(files: readonly string[]): string[] {
  return [...new Set(files.filter(isPythonManifest).map((f) => posix.dirname(f)))].sort();
}

/**
 * A uv workspace's members (`[tool.uv.workspace]` in the root pyproject.toml,
 * less its `exclude`), as package.json `workspaces` lists a JavaScript one;
 * without members, or when they name no manifest, every manifest is a workspace.
 */
function pythonWorkspaceDirs(input: DiscoveryInput): WorkspaceList {
  const every = pythonManifestDirs(input.files);
  const uv = tableAt(readToml(input, 'pyproject.toml'), 'tool', 'uv', 'workspace');
  const members = strings(uv?.members);
  if (members.length === 0) return { source: 'none', dirs: every };
  const excluded = strings(uv?.exclude).map((glob) => `!${glob}`);
  const dirs = dirsMatching([...members, ...excluded], every);
  return { source: 'pyproject.toml', dirs: dirs.length > 0 ? dirs : every };
}

function pythonWorkspaceAt(input: DiscoveryInput, dir: string): DiscoveredWorkspace {
  const pyproject = readToml(input, inside(dir, 'pyproject.toml'));
  const deps = pythonDependencies(pyproject);
  return {
    name: pythonName(input, dir, pyproject),
    path: dir,
    language: 'py',
    category: pythonCategoryOf(dir, deps),
    framework: pythonFrameworkOf(deps),
    router: 'none',
  };
}

/** Every Python workspace: each directory holding a manifest, or a uv workspace's members. */
function pythonWorkspaces(input: DiscoveryInput): DiscoveredWorkspace[] {
  return pythonWorkspaceDirs(input).dirs.map((dir) => pythonWorkspaceAt(input, dir));
}

// ─── tests ─────────────────────────────────────────────────────────────────

const RUNNERS = ['vitest', 'jest', 'mocha'] as const;
type Runner = (typeof RUNNERS)[number];
const RUNNER_CONFIGS: Record<Runner, RegExp> = {
  vitest: /^vitest\.config\.[cm]?[jt]s$/,
  jest: /^jest\.config\.([cm]?[jt]s|json)$/,
  mocha: /^\.mocharc(\.[a-z]+)?$/,
};

/** The runner's config file directly in the workspace, or jest's key in its package.json. */
function runnerConfig(
  input: DiscoveryInput,
  dir: string,
  runner: Runner,
  manifest: Manifest | null,
) {
  const own = filesUnder(input, dir).find((f) => {
    const rest = dir === '.' ? f : f.slice(dir.length + 1);
    return RUNNER_CONFIGS[runner].test(rest);
  });
  if (own) return { path: own, text: input.read(own) ?? '' };
  if (runner === 'jest' && manifest?.jest !== undefined)
    return { path: inside(dir, 'package.json'), text: JSON.stringify(manifest.jest) };
  return null;
}

/**
 * Coverage in the config or in a preset it extends, jest's `collectCoverage: true`, or
 * `--coverage` on the test script.
 */
function coverageOn(
  input: DiscoveryInput,
  config: { path: string; text: string },
  manifest: Manifest | null,
): boolean {
  const script = manifest?.scripts?.test;
  return (
    measuresCoverage(config.path, (path) =>
      path === config.path ? config.text : input.read(path),
    ) ||
    /["']?collectCoverage["']?\s*:\s*true/.test(withoutComments(config.text)) ||
    (typeof script === 'string' && /--coverage\b/.test(script))
  );
}

/** One workspace's runner, its config and whether it measures coverage. */
export function testsAt(input: DiscoveryInput, dir: string): DiscoveredTests {
  const manifest = manifestOf(input, dir);
  const deps = dependencies(manifest);
  const runner = RUNNERS.find((r) => r in deps);
  if (!runner) return { workspace: dir, runner: 'none', config: null, coverage: false };
  const config = runnerConfig(input, dir, runner, manifest);
  return {
    workspace: dir,
    runner,
    config: config?.path ?? null,
    coverage: coverageOn(input, config ?? { path: '', text: '' }, manifest),
  };
}

/** The pytest config a Python workspace holds: its pytest.ini, else its pyproject.toml's `[tool.pytest.ini_options]`. */
function pytestConfig(
  input: DiscoveryInput,
  dir: string,
  pyproject: Table | null,
): string | null {
  const ini = inside(dir, 'pytest.ini');
  if (input.files.includes(ini)) return ini;
  if (tableAt(pyproject, 'tool', 'pytest', 'ini_options'))
    return inside(dir, 'pyproject.toml');
  return null;
}

/** One Python workspace's runner: pytest by its config or dependency, else unittest by `test_*.py` files. */
export function pythonTestsAt(input: DiscoveryInput, dir: string): DiscoveredTests {
  const pyproject = readToml(input, inside(dir, 'pyproject.toml'));
  const deps = pythonDependencies(pyproject);
  const coverage =
    deps.has('pytest-cov') ||
    deps.has('coverage') ||
    tableAt(pyproject, 'tool', 'coverage') !== null;
  const config = pytestConfig(input, dir, pyproject);
  if (config !== null || deps.has('pytest'))
    return { workspace: dir, runner: 'pytest', config, coverage };
  const unittest = filesUnder(input, dir).some((f) =>
    /^test_.*\.py$/.test(posix.basename(f)),
  );
  if (unittest) return { workspace: dir, runner: 'unittest', config: null, coverage };
  return { workspace: dir, runner: 'none', config: null, coverage: false };
}

/** Why a workspace's tests are missing, in its own language's terms. */
const NO_RUNNER: Record<Language, string> = {
  ts: 'has no vitest, jest or mocha in its dependencies',
  js: 'has no vitest, jest or mocha in its dependencies',
  py: 'has no pytest in its pyproject.toml, no pytest.ini and no test_*.py file',
};

/** Every workspace's tests; one with no runner is missing. */
export function testsOf(
  input: DiscoveryInput,
  workspaces: readonly DiscoveredWorkspace[],
): Settled<DiscoveredTests[]> {
  const tests = workspaces.map((ws) =>
    ws.language === 'py' ? pythonTestsAt(input, ws.path) : testsAt(input, ws.path),
  );
  const missing = workspaces
    .filter((_ws, at) => tests[at]!.runner === 'none')
    .map((ws) => ({ field: 'tests', why: `${ws.path} ${NO_RUNNER[ws.language]}` }));
  return { value: tests, missing };
}

// ─── storybook ─────────────────────────────────────────────────────────────

/** The declared `storybook` range, else the first `@storybook/*` one. */
function storybookRange(deps: Readonly<Record<string, string>>): string | null {
  if (deps.storybook) return deps.storybook;
  const scoped = Object.keys(deps)
    .filter((name) => name.startsWith('@storybook/'))
    .sort();
  return scoped.length > 0 ? deps[scoped[0]!]! : null;
}

/** The first workspace with a Storybook dependency and a tracked `.storybook/`. */
export function storybookOf(
  input: DiscoveryInput,
  workspaces: readonly DiscoveredWorkspace[],
): Settled<Storybook> {
  for (const ws of workspaces) {
    const version = storybookRange(dependencies(manifestOf(input, ws.path)));
    const configured = filesUnder(input, ws.path).some((f) =>
      f.startsWith(inside(ws.path, '.storybook/')),
    );
    if (version && configured) return settled({ workspace: ws.path, version });
  }
  return settled(null, {
    field: 'storybook',
    why: 'No workspace has a storybook dependency beside a tracked .storybook/',
  });
}

// ─── acceptance ────────────────────────────────────────────────────────────

const SPEC = /\.(spec|test)\.[cm]?[jt]sx?$/;
const PLAYWRIGHT_CONFIG = /(^|\/)playwright\.config\.[cm]?[jt]s$/;

/** The shallowest directories holding `files`: none nested inside another. */
function roots(files: readonly string[]): string[] {
  const dirs = [...new Set(files.map((f) => posix.dirname(f)))].sort();
  return dirs.filter(
    (dir) =>
      !dirs.some(
        (other) => other !== dir && (other === '.' || dir.startsWith(`${other}/`)),
      ),
  );
}

/** Whether the root or any workspace depends on `name`. */
function anyDepends(
  input: DiscoveryInput,
  workspaces: readonly DiscoveredWorkspace[],
  name: string,
): boolean {
  return ['.', ...workspaces.map((ws) => ws.path)].some(
    (dir) => name in dependencies(manifestOf(input, dir)),
  );
}

/** The directory a playwright config names as `testDir` (default `tests`), repo-relative. */
export function playwrightTestDir(configPath: string, text: string): string {
  const named = /\btestDir\s*:\s*(['"`])([^'"`]+)\1/.exec(withoutComments(text));
  return posix.join(posix.dirname(configPath), named?.[2] ?? 'tests');
}

function playwrightSpecs(input: DiscoveryInput): DiscoveredAcceptance {
  const dirs = input.files
    .filter((f) => PLAYWRIGHT_CONFIG.test(f))
    .map((config) => playwrightTestDir(config, input.read(config) ?? ''));
  const specs = input.files.filter(
    (f) => SPEC.test(f) && dirs.some((dir) => dir === '.' || f.startsWith(`${dir}/`)),
  );
  return { kind: 'playwright', specs: specs.length, paths: [...new Set(dirs)].sort() };
}

function cypressSpecs(input: DiscoveryInput): DiscoveredAcceptance {
  const specs = input.files.filter((f) => /(^|\/)cypress\/e2e\//.test(f));
  const paths = [
    ...new Set(
      specs.map((f) => f.slice(0, f.indexOf('cypress/e2e/') + 'cypress/e2e'.length)),
    ),
  ];
  return { kind: 'cypress', specs: specs.length, paths: paths.sort() };
}

/** Gherkin, else Playwright specs under its testDir, else Cypress e2e specs; else none. */
export function acceptanceOf(
  input: DiscoveryInput,
  workspaces: readonly DiscoveredWorkspace[],
): Settled<DiscoveredAcceptance> {
  const features = input.files.filter((f) => f.endsWith('.feature'));
  if (features.length > 0)
    return settled({ kind: 'gherkin', specs: features.length, paths: roots(features) });
  if (anyDepends(input, workspaces, '@playwright/test')) {
    const playwright = playwrightSpecs(input);
    if (playwright.specs > 0) return settled(playwright);
  }
  if (anyDepends(input, workspaces, 'cypress')) {
    const cypress = cypressSpecs(input);
    if (cypress.specs > 0) return settled(cypress);
  }
  return settled(
    { kind: 'none', specs: 0, paths: [] },
    {
      field: 'acceptance',
      why: 'No .feature file, Playwright spec under its testDir or Cypress e2e spec',
    },
  );
}

// ─── scaffolding ───────────────────────────────────────────────────────────

/** An import alias through `compilerOptions.paths` (relative to `baseUrl`), repo-relative; `null` when no path matches. */
export function resolveAlias(
  alias: string,
  tsconfig: Record<string, unknown> | null,
  dir: string,
): string | null {
  const options = isObject(tsconfig?.compilerOptions) ? tsconfig.compilerOptions : {};
  const paths = isObject(options.paths) ? options.paths : {};
  const base = posix.join(
    dir,
    typeof options.baseUrl === 'string' ? options.baseUrl : '.',
  );
  for (const [pattern, targets] of Object.entries(paths)) {
    const target = Array.isArray(targets) ? targets[0] : undefined;
    if (typeof target !== 'string') continue;
    const prefix = pattern.endsWith('*') ? pattern.slice(0, -1) : null;
    if (prefix !== null && alias.startsWith(prefix))
      return posix.join(base, target.replace('*', alias.slice(prefix.length)));
    if (pattern === alias) return posix.join(base, target);
  }
  return null;
}

function scaffoldAt(input: DiscoveryInput, dir: string): Settled<Scaffold | null> {
  const from = inside(dir, 'components.json');
  const aliases = readObject(input, from)?.aliases;
  const alias = isObject(aliases) ? aliases.ui : undefined;
  if (typeof alias !== 'string')
    return settled(null, { field: 'scaffolding', why: `${from} has no aliases.ui` });
  const path = resolveAlias(alias, readObject(input, inside(dir, 'tsconfig.json')), dir);
  if (path === null)
    return settled(null, {
      field: 'scaffolding',
      why: `${from} names ${alias}, which no compilerOptions.paths in ${inside(dir, 'tsconfig.json')} resolves`,
    });
  return settled({ generator: 'shadcn', from, path });
}

/** Every shadcn `components.json` at the root or a workspace, its `aliases.ui` resolved to a path. */
export function scaffoldingOf(
  input: DiscoveryInput,
  workspaces: readonly DiscoveredWorkspace[],
): Settled<Scaffold[]> {
  const dirs = [...new Set(['.', ...workspaces.map((ws) => ws.path)])];
  const found = dirs
    .filter((dir) => input.files.includes(inside(dir, 'components.json')))
    .map((dir) => scaffoldAt(input, dir));
  return {
    value: found.flatMap((s) => (s.value ? [s.value] : [])),
    missing: found.flatMap((s) => s.missing),
  };
}

// ─── the whole ─────────────────────────────────────────────────────────────

/** Everything the files say about the repository, or why it is out of scope. */
export function discover(
  input: DiscoveryInput,
  caller: { repo: string | null; commit: string },
): Discovery | OutOfScope {
  const languages = languagesOf(input);
  if ('outOfScope' in languages) return languages;
  const js = languages.value.find((l): l is JsLanguage => l !== 'py') ?? null;
  const workspaces = workspacesOf(input).value;
  const fields = {
    repo: repoOf(caller.repo),
    // Absent by nature with no JavaScript, so not missing.
    node: js ? nodeOf(input) : settled(null),
    packageManager: js ? packageManagerOf(input) : settled(null),
    monorepo: monorepoOf(input),
    tests: testsOf(input, workspaces),
    storybook: storybookOf(input, workspaces),
    acceptance: acceptanceOf(input, workspaces),
    scaffolding: scaffoldingOf(input, workspaces),
  };
  return {
    schema: 1,
    repo: fields.repo.value,
    commit: caller.commit,
    languages: languages.value,
    language: js,
    node: fields.node.value,
    packageManager: fields.packageManager.value,
    monorepo: fields.monorepo.value,
    workspaces,
    tests: fields.tests.value,
    storybook: fields.storybook.value,
    acceptance: fields.acceptance.value,
    scaffolding: fields.scaffolding.value,
    missing: Object.values(fields).flatMap((field) => field.missing),
  };
}
