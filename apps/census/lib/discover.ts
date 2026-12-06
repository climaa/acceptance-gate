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
 * gap: neither is something an audit's level needs.
 */
import { posix } from 'node:path';
import { z } from 'zod';

import { code as withoutComments, hasCoverageBlock } from './collect/code.ts';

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

const workspaceSchema = z.strictObject({
  name: z.string().min(1),
  /** Repo-relative; `.` for a single package. */
  path: z.string().min(1),
  category: z.enum(['apps', 'packages', 'scripts']),
  framework: z.enum(['next', 'expo', 'vite', 'cra', 'remix', 'express', 'none']),
  router: z.enum(['app', 'pages', 'none']),
});
export type DiscoveredWorkspace = z.infer<typeof workspaceSchema>;

const testsSchema = z.strictObject({
  workspace: z.string().min(1),
  runner: z.enum(['vitest', 'jest', 'mocha', 'none']),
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
  workspaces: z.enum(['pnpm-workspace.yaml', 'package.json', 'none']),
});

export const discoverySchema = z.strictObject({
  schema: z.literal(1),
  repo: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/, 'expected owner/name')
    .nullable(),
  commit: z.string().regex(/^[0-9a-f]{40}$/, 'expected a 40-hex commit'),
  language: z.enum(['ts', 'js']),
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
export type Discovery = z.infer<typeof discoverySchema>;
type NodeVersion = z.infer<typeof nodeSchema>;
type PackageManager = z.infer<typeof packageManagerSchema>;
type Monorepo = z.infer<typeof monorepoSchema>;
type Storybook = Discovery['storybook'];

/** Why a repository is not measured at all: only JavaScript and TypeScript are. */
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

/** `ts` when any TypeScript is tracked, else `js`; out of scope without a root package.json or either. */
export function languageOf(input: DiscoveryInput): Settled<'ts' | 'js'> | OutOfScope {
  if (manifestOf(input, '.') === null)
    return {
      outOfScope:
        'No root package.json: only JavaScript and TypeScript repositories are measured',
    };
  if (input.files.some((f) => TS.test(f))) return settled('ts');
  if (input.files.some((f) => JS.test(f))) return settled('js');
  return {
    outOfScope:
      'No tracked JavaScript or TypeScript file: only those repositories are measured',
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

/** The directories holding a tracked package.json that the globs (and none of their `!` negations) name. */
export function expandWorkspaces(
  globs: readonly string[],
  files: readonly string[],
): string[] {
  const include = globs.filter((g) => !g.startsWith('!')).map(globPattern);
  const exclude = globs
    .filter((g) => g.startsWith('!'))
    .map((g) => globPattern(g.slice(1)));
  return files
    .filter((f) => f.endsWith('/package.json') && !f.includes('node_modules/'))
    .map((f) => posix.dirname(f))
    .filter(
      (dir) => include.some((p) => p.test(dir)) && !exclude.some((p) => p.test(dir)),
    )
    .sort();
}

/** Where the workspace list comes from, and the directories it names. */
function workspaceDirs(input: DiscoveryInput): {
  source: Monorepo['workspaces'];
  dirs: string[];
} {
  const pnpm = pnpmWorkspacePackages(input.read('pnpm-workspace.yaml'));
  if (pnpm)
    return { source: 'pnpm-workspace.yaml', dirs: expandWorkspaces(pnpm, input.files) };
  const declared = manifestWorkspaces(manifestOf(input, '.'));
  if (declared)
    return { source: 'package.json', dirs: expandWorkspaces(declared, input.files) };
  return { source: 'none', dirs: ['.'] };
}

/** `turbo.json` (or `.jsonc`) → turbo, `nx.json` → nx, otherwise none. */
function monorepoTool(files: readonly string[]): Monorepo['tool'] {
  if (files.includes('turbo.json') || files.includes('turbo.jsonc')) return 'turbo';
  if (files.includes('nx.json')) return 'nx';
  return 'none';
}

/** The monorepo tool, and where the workspace list is declared. */
export function monorepoOf(input: DiscoveryInput): Settled<Monorepo> {
  return settled({
    tool: monorepoTool(input.files),
    workspaces: workspaceDirs(input).source,
  });
}

/** The framework a workspace's dependencies name; the most specific wins (Remix over the Vite it builds with). */
export function frameworkOf(
  deps: Readonly<Record<string, string>>,
): DiscoveredWorkspace['framework'] {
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

function workspaceAt(input: DiscoveryInput, dir: string): DiscoveredWorkspace {
  const manifest = manifestOf(input, dir);
  const framework = frameworkOf(dependencies(manifest));
  return {
    name: typeof manifest?.name === 'string' && manifest.name ? manifest.name : dir,
    path: dir,
    category: categoryOf(dir, framework),
    framework,
    router: framework === 'next' ? routerOf(input, dir) : 'none',
  };
}

/** Every workspace the root declares, or the root itself as one package at `.`. */
export function workspacesOf(input: DiscoveryInput): Settled<DiscoveredWorkspace[]> {
  const { dirs } = workspaceDirs(input);
  return settled((dirs.length > 0 ? dirs : ['.']).map((dir) => workspaceAt(input, dir)));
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

/** A coverage block in the config, jest's `collectCoverage: true`, or `--coverage` on the test script. */
function coverageOn(configText: string, manifest: Manifest | null): boolean {
  const script = manifest?.scripts?.test;
  return (
    hasCoverageBlock(configText) ||
    /["']?collectCoverage["']?\s*:\s*true/.test(withoutComments(configText)) ||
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
    coverage: coverageOn(config?.text ?? '', manifest),
  };
}

/** Every workspace's tests; one with no runner is missing. */
export function testsOf(
  input: DiscoveryInput,
  workspaces: readonly DiscoveredWorkspace[],
): Settled<DiscoveredTests[]> {
  const tests = workspaces.map((ws) => testsAt(input, ws.path));
  const missing = tests
    .filter((t) => t.runner === 'none')
    .map((t) => ({
      field: 'tests',
      why: `${t.workspace} has no vitest, jest or mocha in its dependencies`,
    }));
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
  const language = languageOf(input);
  if ('outOfScope' in language) return language;
  const workspaces = workspacesOf(input).value;
  const fields = {
    repo: repoOf(caller.repo),
    node: nodeOf(input),
    packageManager: packageManagerOf(input),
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
    language: language.value,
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
