#!/usr/bin/env node
// `pnpm census:measure`: measure the repository and write the two files census is
// built from, apps/census/measurement.json and apps/census/history.json.
//
// A person runs it, before a planning session or after a wave, and commits what
// it writes in its own pull request. It is never in `pnpm gate`, the pre-push hook
// or a release: it runs every workspace's suite, a Storybook build and fallow,
// which takes minutes. Everything it decides lives in `lib/`, unit-tested; this
// file only spawns, reads and writes. Its work is behind `main()`, so importing it
// runs nothing.
//
// It refuses a dirty tree (the measurement names a commit, and a dirty tree is not
// that commit) unless `--allow-dirty` is passed, and it writes nothing when either
// file fails validation: it prints every failing path and exits 1.
//
// Each app with a serve entry is also read in a browser, as published and as built
// here, for how much its pages shift (scripts/layout-shift-stage.mjs). That stage
// spawns its measurer and waits for it: this file stays synchronous.
//
// `--root <checkout> --out <dir>` measures ANOTHER checkout with this code: a
// repository seeded from this one, which carries a `census.config.json` at its
// root (lib/config.ts) and none of census. Both files, a copy of the config, its
// look (`look/`: tokens, faces and woff2, lib/look.ts) and the scratch directory
// then go under `<dir>`, and nothing is written inside the
// checkout that git would report. Its suites run under whatever Node is first on
// PATH, so the caller puts the checkout's own there. Before a workspace's suite,
// it runs through turbo the tasks the checkout's `test` task depends on there
// (lib/collect/prerequisites.ts); one that fails leaves that workspace's code
// unmeasured, naming it, and the rest of the measurement goes on.
//
// A checkout with no `census.config.json`, or one that leaves fields out, has its
// config discovered from its tracked files (lib/detect.ts): its apps from the
// workspaces with a framework, each `.feature` attributed to the app that holds
// it or that its folder or name says, every field the file states laid over that
// whole. A feature no rule attributes counts in the suite, is credited to no app
// and is named in the log. The config the run used is the one written under
// `<dir>`, so a person can copy it back as the checkout's own.
//
// `--config <discovery.json> --level <1-4>`, beside `--root` and `--out`, is audit
// mode: it measures a repository this one does not own, from the discovery
// `census:discover` wrote about it (lib/discover.ts) rather than a
// `census.config.json` (lib/config.ts, `configFromDiscovery`). The level decides
// which stages run (lib/stages.ts). Level 1 runs nothing of the repository: no
// install, no suite, no Storybook build, only git and the pinned tools reading
// its files, fallow through npx and the Python ones through uvx. Code and Visual
// are unmeasured, the routes' loading, error and not-found states are still read
// from file names, Acceptance counts the discovered suite, and the discovery is
// written beside the measurement.
// fallow reads only JavaScript and TypeScript, and runs only when a workspace is
// either; a Python workspace's Health is read by radon, complexipy and vulture,
// pinned through uvx (lib/collect/python-health.ts), each run once from the
// scratch directory over the absolute paths of the Python workspaces' tracked
// files. With no uvx, the Python workspaces are unmeasured and the rest goes on.
// Levels 2 to 4 run the repository and need a container that does not exist
// yet: the run refuses them, exiting 2.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cropToDesignPixels, decodePng, tileDistance } from '@gate/visual-diff/tile';

import { chartScaleCss } from '../lib/chart-scale.ts';
import {
  categoryOf,
  gapCounts,
  historyPoint,
  measurementDiff,
  withPoint,
} from '../lib/assemble.ts';
import {
  acceptanceValues,
  auditAcceptanceValues,
  auditSuiteCount,
  scenariosOf,
} from '../lib/collect/acceptance.ts';
import {
  acceptedField,
  withoutAcceptedCouplings,
  withoutOwnSheetCouplings,
} from '../lib/accepted-couplings.ts';
import { leftToParent } from '../lib/core-packages.ts';
import {
  configStems,
  listedStems,
  tierBoardsOwner,
  workspaceBoards,
} from '../lib/collect/boards.ts';
import { codeValue, linesFloor, measuresCoverage } from '../lib/collect/code.ts';
import { conventionLoads, withoutConventionLoads } from '../lib/collect/conventions.ts';
import {
  generatedFiles,
  pythonWithoutGenerated,
  withoutGenerated,
} from '../lib/collect/generated.ts';
import { deadCode } from '../lib/collect/dead-code.ts';
import { fileFacts, repositoryHealth, workspaceHealth } from '../lib/collect/health.ts';
import {
  NO_PYTHON,
  pythonFiles,
  pythonWorkspaceHealth,
  readPythonReports,
  withPythonFindings,
  withPythonHealth,
  withoutLoadedModules,
} from '../lib/collect/python-health.ts';
import { ownTests, withoutWorkspaces } from '../lib/collect/left-out.ts';
import { mayShift } from '../lib/collect/may-shift.ts';
import { testPrerequisites } from '../lib/collect/prerequisites.ts';
import { inWorkspace, testedAsProcess } from '../lib/collect/process.ts';
import { sumKinds, testKinds } from '../lib/collect/test-kinds.ts';
import { routerFiles, within } from '../lib/collect/router-files.ts';
import {
  LANE_CONFIG,
  lanesIn,
  scenariosNotRun,
  scenariosRun,
} from '../lib/collect/bdd-lanes.ts';
import { pageMetadata } from '../lib/collect/page-metadata.ts';
import { exportsErrorBoundary, routeStates } from '../lib/collect/routes.ts';
import { screenStates } from '../lib/collect/screen-states.ts';
import { driftedStories, tileRows } from '../lib/collect/tiles.ts';
import {
  appComponents,
  appModules,
  appVisual,
  indexDocs,
  indexStories,
  shotsOf,
  storyIdsOf,
  storyImports,
  storyParts,
  UI_PACKAGES,
  uiVisual,
} from '../lib/collect/visual.ts';
import {
  CHECKOUT_CONFIG,
  configFromDiscovery,
  configProblems,
  DEFAULT_CONFIG,
  parseOverrides,
  readConfig,
  readDiscovery,
  statesEveryField,
} from '../lib/config.ts';
import { detectConfig, isLocalFeature } from '../lib/detect.ts';
import { featureName, unmappedFeatures } from '../lib/features.ts';
import { discover, frameworkOf, githubRepo } from '../lib/discover.ts';
import { deriveGaps } from '../lib/gaps.ts';
import {
  LEVELS,
  fallowGroupings,
  fallowInvocation,
  pythonToolInvocation,
  stagesFor,
} from '../lib/stages.ts';
import { validateHistory, validateMeasurement } from '../lib/validate.ts';
import { unvisitableRoutes } from '../lib/collect/route-visits.ts';
import { layoutShiftStage } from './layout-shift-stage.mjs';
import { routeVisitsStage } from './route-visits-stage.mjs';

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FALLOW_VERSION = '3.36.0';
/** The Python tools' versions, run pinned through uvx as fallow is through npx. */
const PYTHON_TOOLS = { radon: '6.0.1', complexipy: '9.0.0', vulture: '2.16' };
/** Why a Python workspace's Health is unmeasured when uvx cannot be spawned. */
const NO_UVX = 'uvx is not installed';
/**
 * What one run measures and where it writes. This repository until `main()` reads
 * `--root` and `--out`; `target()` is the only place that sets them.
 */

/** The checkout being measured. */
let ROOT = HERE;
/** Scratch: every suite's reports and fallow's snapshot. Emptied at the start of a run. */
let OUT = join(ROOT, '.census');
/**
 * Where every suite's child processes write their NODE_V8_COVERAGE files: the
 * evidence a script its tests spawn was run, which vitest's coverage cannot see.
 */
let CHILDREN = join(OUT, 'child-coverage');
/** Where measurement.json and history.json are read from and written to. */
let DATA = join(ROOT, 'apps', 'census');
/** What the measured repository says about itself (lib/config.ts). */
let CONFIG = DEFAULT_CONFIG;
/** Another checkout is being measured: its own fallow, its config beside the output. */
let ELSEWHERE = false;
/** Audit mode: what census:discover said about a checkout this one does not own. */
let DISCOVERY = null;
/**
 * A checkout whose config was discovered, wholly or in part (lib/detect.ts): the
 * tracked `.feature` files the config was attributed from, the features no rule
 * attributed, and its discovered JavaScript and TypeScript workspaces.
 */
let DISCOVERED = null;
/** How much of the checkout runs (CONTEXT.md, _level_); 4 outside audit mode. */
let LEVEL = 4;
/** The stages the level runs (lib/stages.ts). */
let STAGES = stagesFor(LEVEL, false);
const CONFIG_NAMES = [
  'vitest.config.mts',
  'vitest.config.ts',
  'vitest.config.mjs',
  'vitest.config.js',
];
const CODE_FILE = /\.(ts|tsx|mts|mjs|js|cjs)$/;
const PYTHON_FILE = /\.py$/;
/** A discovered Python workspace; every other is JavaScript or TypeScript, as each outside an audit is. */
const isPython = (ws) => ws.language === 'py';
const CONFIG_FILE =
  /(^|\/)(vitest|eslint|next|postcss|playwright)\.config\.[a-z]+$|\.d\.ts$/;
const BIG = 256 * 1024 * 1024;

const log = (line) => process.stderr.write(`census: ${line}\n`);
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: BIG }).trim();
const tracked = (...paths) =>
  git('ls-files', '--', ...paths)
    .split('\n')
    .filter(Boolean);

/** A file of the checkout, by its repo-relative path; throws when it cannot be read. */
const readSource = (...path) => readFileSync(join(ROOT, ...path), 'utf8');

/** A file's text, or `undefined` when it cannot be read. */
function readIfAny(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

/** The same, for a file of the checkout (lib/collect/conventions.ts). */
const readTracked = (file) => readIfAny(join(ROOT, file));

function fail(message, code = 1) {
  log(message);
  process.exit(code);
}

/** Exit naming every problem, when there is any. */
function failOn(problems, what, hint = '') {
  if (problems?.length > 0)
    fail(`${what} ${problems.length} problem(s)${hint}:\n  ${problems.join('\n  ')}`);
}

/** A JSON file a person handed the run, or exit saying it is not JSON. */
function readJsonOrFail(file) {
  try {
    return readJson(file);
  } catch (error) {
    return fail(`${file} is not JSON: ${error.message}`);
  }
}

/** The value after a flag; `undefined` when the flag is absent. */
function flagValue(name, what) {
  const at = process.argv.indexOf(name);
  if (at === -1) return undefined;
  const value = process.argv[at + 1];
  if (!value || value.startsWith('--')) fail(`${name} needs ${what}`);
  return value;
}

/** The value after a flag, as an absolute path; `undefined` when the flag is absent. */
function pathFlag(name, what = 'a directory') {
  const value = flagValue(name, what);
  return value === undefined ? undefined : resolve(value);
}

function levelFlag() {
  const value = flagValue('--level', 'a level, 1 to 4');
  if (value === undefined) return undefined;
  const level = Number(value);
  if (!LEVELS.includes(level)) fail(`--level ${value} is not a level: one of 1, 2, 3, 4`);
  return level;
}

/**
 * `--config` and `--level`, when given: they go together, and only beside
 * `--root` and `--out`. Any other combination exits naming the rule.
 */
function auditFlags(elsewhere) {
  const config = pathFlag('--config', 'a discovery.json');
  const level = levelFlag();
  if (config === undefined && level === undefined) return undefined;
  if (config === undefined)
    fail('--level goes with --config <discovery.json>: without one the run is level 4');
  if (!elsewhere)
    fail(
      '--config needs --root <checkout> and --out <dir>: an audit measures a checkout this one does not own, and writes outside it',
    );
  if (level === undefined)
    fail('--config needs --level <1-4>: an audit names how much of the checkout runs');
  return { config, level };
}

/** Audit mode: the level's plan, or exit 2 refusing it; then the discovery, or exit naming every problem. */
function enterAudit({ config, level }) {
  const plan = stagesFor(level, true);
  if ('refusal' in plan) fail(plan.refusal, 2);
  if (!existsSync(config)) fail(`--config ${config} does not exist`);
  const read = readDiscovery(readJsonOrFail(config));
  failOn(read.problems, `${config} has`);
  DISCOVERY = read.discovery;
  CONFIG = configFromDiscovery(read.discovery);
  LEVEL = level;
  STAGES = plan;
}

/** What the config's rules ask of the checkout, given its `.feature` files. */
const checkoutFacts = (featureFiles) => ({
  has: (path) => existsSync(join(ROOT, path)),
  featureNames: featureFiles.map(featureName),
  routes: (path) => routeStates(appRouteFiles({ path })).map((r) => r.route),
  tracks: (path) => tracked(path).length > 0,
});

/**
 * This repository's config: the constants, with its apps' serve entries laid over
 * them from a file of their own (lib/config.ts, `serve`); or exit naming every problem.
 */
function ownConfig() {
  const file = join(DATA, 'serve.json');
  let serve;
  try {
    serve = readJson(file);
  } catch (error) {
    fail(`${file} cannot be read: ${error.message}`);
  }
  const read = readConfig(
    { ...DEFAULT_CONFIG, serve },
    checkoutFacts(tracked('apps/e2e/features/**/*.feature')),
  );
  failOn(read.problems, `this repository's config, with ${file}, has`);
  return read.config;
}

/**
 * The checkout's config: its own `census.config.json` when that states every
 * field, else what its tracked files say with whatever the file states laid over
 * it (lib/detect.ts); or exit naming every problem.
 */
function checkoutConfig() {
  const file = join(ROOT, CHECKOUT_CONFIG);
  const present = existsSync(file);
  const value = present ? readJsonOrFail(file) : {};
  if (!present || !statesEveryField(value)) return discoveredConfig(file, present, value);
  const read = readConfig(
    value,
    checkoutFacts(tracked('apps/e2e/features/**/*.feature')),
  );
  failOn(read.problems, `${file} has`);
  return read.config;
}

/** A git answer, or `null` when git has none (a checkout with no origin). */
function gitOrNull(...args) {
  try {
    return git(...args);
  } catch {
    return null;
  }
}

/** What census:discover would say about the checkout, read in place; or exit 2 out of scope. */
function discoverCheckout() {
  const found = discover(
    { files: tracked('.'), read: (file) => readTracked(file) ?? null },
    {
      repo: githubRepo(gitOrNull('remote', 'get-url', 'origin')),
      commit: git('rev-parse', 'HEAD'),
    },
  );
  if ('outOfScope' in found) fail(`out of scope: ${found.outOfScope}`, 2);
  return found;
}

/** The config discovered from the checkout's files, the fields `value` states laid over it. */
function discoveredConfig(file, present, value) {
  const stated = parseOverrides(value);
  failOn(stated.problems, `${file} has`);
  const discovery = discoverCheckout();
  const featureFiles = tracked('*.feature');
  const detected = detectConfig(discovery, featureFiles, stated.overrides);
  const problems =
    detected.problems ??
    configProblems(detected.config, checkoutFacts(featureFiles), {
      everyFeature: stated.overrides.features !== undefined,
    });
  failOn(
    problems,
    'the discovered config has',
    `; state the field in ${file} to settle it`,
  );
  const { config, unattributed } = detected;
  const said = Object.keys(stated.overrides);
  log(
    `${present ? `${CHECKOUT_CONFIG} states ${said.join(', ') || 'nothing'}; the rest is discovered` : `no ${CHECKOUT_CONFIG}: the config is discovered`}: ${
      Object.entries(config.apps)
        .map(([app, path]) => `${app} (${path})`)
        .join(', ') || 'no app'
    }`,
  );
  if (unattributed.length > 0)
    log(
      `feature(s) no rule attributes to an app, counted in the suite and credited to none: ${unattributed.join(', ')}; map them under "features" in ${CHECKOUT_CONFIG}`,
    );
  DISCOVERED = {
    featureFiles,
    unattributed,
    workspaces: discovery.workspaces.filter((ws) => !isPython(ws)),
  };
  return config;
}

/** Point the run at another checkout when `--root` and `--out` say so; else read this one's config. */
function target() {
  const root = pathFlag('--root');
  const out = pathFlag('--out');
  const audit = auditFlags(root !== undefined || out !== undefined);
  if (root === undefined && out === undefined) {
    CONFIG = ownConfig();
    return;
  }
  if (root === undefined || out === undefined)
    fail(
      '--root <checkout> and --out <dir> go together: one names what is measured, the other where it is written',
    );
  if (!existsSync(root)) fail(`--root ${root} does not exist`);
  ROOT = root;
  DATA = out;
  OUT = join(out, '.census');
  CHILDREN = join(OUT, 'child-coverage');
  ELSEWHERE = true;
  if (audit) enterAudit(audit);
  else CONFIG = checkoutConfig();
}

/** Run a command; its status and what it printed. */
function spawn(command, args, cwd = ROOT, env = {}) {
  return spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: BIG,
    env: { ...process.env, ...env },
  });
}

/** How a command that exited non-zero reads in the log: its status and the tail of what it printed. */
function exited(label, result) {
  return `${label} exited ${result.status}\n${(result.stderr || result.stdout).slice(-4000)}`;
}

/** Run a command; its stdout, or exit with what it printed. */
function run(command, args, cwd = ROOT, { allowExit = false, env = {} } = {}) {
  const result = spawn(command, args, cwd, env);
  if (result.status !== 0 && !allowExit) {
    fail(exited(`${command} ${args.join(' ')}`, result));
  }
  return result.stdout;
}

function workspaces() {
  // A discovered workspace keeps its framework and router: level 1 reads routes by them.
  if (DISCOVERY) return DISCOVERY.workspaces.map((ws) => ({ ...ws }));
  const packages = tracked('apps/*/package.json', 'packages/*/package.json').map(
    (file) => ({
      name: readJson(join(ROOT, file)).name,
      path: dirname(file),
    }),
  );
  // A discovered config also measures the workspaces outside apps/ and packages/.
  const listed = new Set(packages.map((ws) => ws.path));
  const discovered = (DISCOVERED?.workspaces ?? [])
    .filter((ws) => !listed.has(ws.path))
    .map(({ name, path, category }) => ({ name, path, category }));
  return [
    ...[...packages, ...CONFIG.pseudoWorkspaces].map((ws) => ({
      ...ws,
      category: categoryOf(ws.path),
    })),
    ...discovered,
  ];
}

/** The workspaces to measure, and the core packages a child leaves to its parent (lib/core-packages.ts). */
function measurable() {
  const all = workspaces();
  const left = DISCOVERY ? [] : leftToParent(CONFIG.repo, all);
  if (left.length > 0)
    log(`left to the parent to measure: ${left.map((ws) => ws.path).join(', ')}`);
  return {
    list: all.filter((ws) => !left.includes(ws)),
    leftOut: left.map(({ name, path }) => ({ name, path })),
  };
}

/** The vitest config a workspace runs under, repo-relative, if any. */
function configOf(ws) {
  // The pseudo-workspaces have no config of their own: the shared hermetic one measures them.
  if (CONFIG.pseudoWorkspaces.some((pseudo) => pseudo.path === ws.path))
    return CONFIG.sharedVitestConfig ?? undefined;
  const name = CONFIG_NAMES.find((n) => existsSync(join(ROOT, ws.path, n)));
  return name ? `${ws.path}/${name}` : undefined;
}

/**
 * A suite's tests as unit and integration tests, from vitest's per-file results
 * and each file's source (`lib/collect/test-kinds.ts`). `undefined` for a report
 * that lists no files, so the split is left out rather than written as zeros.
 */
function suiteKinds(report) {
  if (!Array.isArray(report.testResults)) return undefined;
  return testKinds(
    report.testResults.map((file) => ({
      tests: file.assertionResults?.length ?? 0,
      source: readIfAny(file.name) ?? '',
    })),
  );
}

/** The repository's split, when every suite that ran could say its own. */
function vitestKinds(runs) {
  const kinds = [...runs.values()].map((r) => r.kinds);
  return kinds.length > 0 && kinds.every((k) => k !== undefined)
    ? { vitest: sumKinds(kinds) }
    : {};
}

/** One suite run: coverage into `.census/<dir>` when the config measures it, test totals always. */
function runSuite(config, dir, leftOut) {
  const measured = measuresCoverage(config, (path) => readTracked(path) ?? '');
  const out = join(OUT, dir);
  const shared = config === CONFIG.sharedVitestConfig;
  const coverage = measured
    ? [
        '--coverage.reporter=json-summary',
        '--coverage.reporter=json',
        `--coverage.reportsDirectory=${out}`,
      ]
    : ['--coverage.enabled=false'];
  log(`vitest ${config}${measured ? ' (coverage)' : ''}`);
  run(
    'pnpm',
    [
      'exec',
      'vitest',
      'run',
      ...(shared ? ['--config', config] : []),
      ...coverage,
      '--reporter=json',
      `--outputFile=${join(out, 'tests.json')}`,
    ],
    shared ? ROOT : join(ROOT, dirname(config)),
    { env: { NODE_V8_COVERAGE: CHILDREN } },
  );
  const report = ownTests(readJson(join(out, 'tests.json')), leftOut, ROOT);
  return {
    measured,
    tests: report.numTotalTests,
    kinds: suiteKinds(report),
    dir: out,
    config,
  };
}

/**
 * Another checkout's suites may need builds on disk first: per workspace path,
 * the first of its turbo `test` prerequisites that failed. Each one runs once,
 * through turbo, so its cache and the checkout's task graph decide. This
 * repository's suites need none beyond what is in source, so nothing runs.
 */
function runPrerequisites(list) {
  const blocked = new Map();
  if (!ELSEWHERE) return blocked;
  const dry = JSON.parse(run('pnpm', ['exec', 'turbo', 'run', 'test', '--dry=json']));
  const passed = new Map();
  for (const ws of list.filter((w) => configOf(w))) {
    for (const task of testPrerequisites(dry, ws.name)) {
      if (!passed.has(task)) passed.set(task, prerequisite(task));
      if (passed.get(task)) continue;
      log(`${ws.path} is unmeasured: its test prerequisite ${task} failed`);
      blocked.set(ws.path, task);
      break;
    }
  }
  return blocked;
}

/** Run one prerequisite through turbo; whether it passed, logging what it printed when not. */
function prerequisite(task) {
  log(`turbo ${task}`);
  const result = spawn('pnpm', [
    'exec',
    'turbo',
    'run',
    task,
    '--output-logs=errors-only',
  ]);
  if (result.status === 0) return true;
  log(exited(task, result));
  return false;
}

function runSuites(list, blocked, leftOut) {
  const runs = new Map();
  for (const ws of list) {
    const config = configOf(ws);
    if (config && !blocked.has(ws.path) && !runs.has(config))
      runs.set(config, runSuite(config, config.replaceAll('/', '_'), leftOut));
  }
  return runs;
}

/**
 * The repo-relative code files some suite's child process loaded. Read once every
 * suite is done; a file a killed process left half-written is skipped by the lib.
 */
function processRuns() {
  const texts = existsSync(CHILDREN)
    ? readdirSync(CHILDREN)
        .filter((name) => name.endsWith('.json'))
        .map((name) => readFileSync(join(CHILDREN, name), 'utf8'))
    : [];
  return testedAsProcess(
    texts,
    tracked('.').filter((f) => CODE_FILE.test(f)),
  );
}

/** Every measured suite's coverage map in one file: fallow takes a single `--coverage`. */
function mergeCoverage(runs) {
  const merged = {};
  for (const r of runs.values()) {
    const file = join(r.dir, 'coverage-final.json');
    if (r.measured && existsSync(file)) Object.assign(merged, readJson(file));
  }
  const path = join(OUT, 'coverage-final.json');
  writeFileSync(path, JSON.stringify(merged));
  return path;
}

/** Whose checkout this run reads (lib/stages.ts, `Checkout`). */
function checkoutKind() {
  return DISCOVERY ? 'audit' : ELSEWHERE ? 'elsewhere' : 'own';
}

function fallow(args) {
  const { command, prefix, suffix } = fallowInvocation(checkoutKind(), FALLOW_VERSION);
  const parsed = JSON.parse(
    run(command, [...prefix, ...args, ...suffix, '--format', 'json'], ROOT, {
      allowExit: true,
    }),
  );
  if (parsed.error) fail(`fallow ${args.join(' ')}: ${parsed.message}`);
  return parsed;
}

function groupsOf(report) {
  return Object.fromEntries(
    report.groups.map((g) => [
      g.key,
      {
        score: g.health_score.score,
        grade: g.health_score.grade,
        penalties: g.health_score.penalties,
      },
    ]),
  );
}

/**
 * fallow's reports without the hidden couplings the config accepts, each stale pair
 * logged, nor those between a component and its own sheet; and the pairs that
 * explained one.
 */
function acceptedReports(reports) {
  const read = withoutAcceptedCouplings(reports, CONFIG.acceptedCouplings ?? []);
  for (const line of read.stale) log(`stale, remove it from the config: ${line}`);
  const has = (path) => existsSync(join(ROOT, path));
  return {
    reports: withoutOwnSheetCouplings(read.reports, has),
    explained: read.explained,
  };
}

/** fallow's reports; `coverage` is the merged map, absent when no suite ran. */
function fallowReports(coverage) {
  log('fallow');
  const cov = coverage === undefined ? [] : ['--coverage', coverage];
  const health = fallow([
    'health',
    '--score',
    '--hotspots',
    '--targets',
    '--file-scores',
    '--coverage-gaps',
    '--css',
    '--report-only',
    ...cov,
    // fallow refuses a snapshot path outside the directory it analyses, and one
    // inside another checkout would be a file git reports there. Nothing reads it.
    ...(ELSEWHERE ? [] : ['--save-snapshot', join('.census', 'snapshot.json')]),
  ]);
  return {
    health,
    complexity: fallow([
      'health',
      '--complexity',
      '--max-cognitive',
      '20',
      '--max-cyclomatic',
      '65535',
      '--max-crap',
      '1000000000',
      '--report-only',
    ]),
    dead: fallow(['dead-code']),
    boundaries: fallow(['list', '--boundaries']),
    dupesMild: fallow(['dupes', '--mode', 'mild']),
    dupesSemantic: fallow(['dupes', '--mode', 'semantic']),
    groups: Object.assign(
      {},
      ...fallowGroupings(checkoutKind(), DISCOVERY?.monorepo.workspaces !== 'none').map(
        (by) =>
          groupsOf(fallow(['health', '--score', '--report-only', '--group-by', by])),
      ),
    ),
  };
}

/** Run one Python tool from `cwd`; what it printed, or `undefined` when uvx is not there to run it. */
function pythonTool(tool, args, cwd, statuses = [0]) {
  const { command, prefix } = pythonToolInvocation(tool, PYTHON_TOOLS[tool]);
  const result = spawn(command, [...prefix, ...args], cwd);
  if (result.error?.code === 'ENOENT') return undefined;
  if (!statuses.includes(result.status))
    fail(exited(`${tool} ${args.slice(0, 2).join(' ')}`, result));
  return result.stdout;
}

/**
 * complexipy's JSON. It writes its results and a cache into the directory it runs
 * in unless told otherwise, so both are pointed into the scratch directory. It
 * exits 1 when a function is over its own default ceiling or a file fails to
 * parse, and still writes its results.
 */
function complexipy(paths, scratch) {
  const output = join(scratch, 'complexipy.json');
  const cache = join(scratch, 'complexipy-cache');
  const flags = ['--output-format', 'json', '--isolated', '--quiet'];
  pythonTool(
    'complexipy',
    [...flags, '--cache-dir', cache, '--output', output, ...paths],
    scratch,
    [0, 1],
  );
  if (!existsSync(output)) fail(`complexipy wrote no ${output}`);
  return readFileSync(output, 'utf8');
}

/**
 * The Python tools' reports over the Python workspaces, or why there are none.
 * Each tool runs once, from the scratch directory, over the absolute paths of
 * the workspaces' tracked `.py` files (lib/collect/python-health.ts,
 * `pythonFiles`): none of them reads the checkout's own `pyproject.toml`,
 * `setup.cfg`, `.python-version` or virtualenv, and nothing is written under
 * --root. What each printed is kept in the scratch directory. vulture exits 3
 * when it finds dead code and 1 on a file it cannot parse, reporting the rest.
 */
function pythonReports(list, loads, generated) {
  const scratch = join(OUT, 'python');
  mkdirSync(scratch, { recursive: true });
  const files = pythonFiles(
    tracked('*.py'),
    list.filter(isPython).map((ws) => ws.path),
  );
  if (files.length === 0) return { reports: NO_PYTHON };
  log('radon, complexipy, vulture');
  const paths = files.map((file) => join(ROOT, file));
  const mi = pythonTool('radon', ['mi', '--json', ...paths], scratch);
  if (mi === undefined) {
    log(`${NO_UVX}: the Python workspaces are unmeasured`);
    return { reason: NO_UVX };
  }
  const outputs = {
    mi,
    cc: pythonTool('radon', ['cc', '--json', ...paths], scratch),
    complexity: complexipy(paths, scratch),
    vulture: pythonTool('vulture', paths, scratch, [0, 1, 3]),
  };
  writeFileSync(join(scratch, 'radon-mi.json'), outputs.mi);
  writeFileSync(join(scratch, 'radon-cc.json'), outputs.cc);
  writeFileSync(join(scratch, 'vulture.txt'), outputs.vulture);
  const sources = new Map(files.map((f) => [f, readSource(f)]));
  const read = readPythonReports(outputs, ROOT, sources);
  return {
    reports: pythonWithoutGenerated(withoutLoadedModules(read, loads.files), generated),
  };
}

function storybookStories() {
  log('storybook build (turbo cache)');
  run('pnpm', [
    'turbo',
    'run',
    'build',
    `--filter=${readJson(join(ROOT, CONFIG.storybook, 'package.json')).name}`,
    '--output-logs=errors-only',
  ]);
  return indexStories(storybookIndex(), CONFIG.storybook);
}

/** The built Storybook's `index.json`. */
const storybookIndex = () =>
  readJson(join(ROOT, CONFIG.storybook, 'storybook-static', 'index.json'));

function visualSources() {
  const tileMaps = tracked('designs/exports/*.tiles.json').map((file) => ({
    board: file
      .split('/')
      .at(-1)
      .replace(/\.tiles\.json$/, ''),
    keys: Object.keys(readJson(join(ROOT, file)).tiles),
  }));
  const tileKeys = tileMaps.flatMap((map) => map.keys);
  const boards = new Map(
    tileMaps.flatMap(({ board, keys }) => [...storyIdsOf(keys)].map((id) => [id, board])),
  );
  const baselines = tracked('packages/visual-diff/__baselines__').filter((f) =>
    f.endsWith('.png'),
  );
  const imports = new Map(
    tracked('*.stories.tsx').map((file) => [file, storyImports(file, readSource(file))]),
  );
  const names = baselines.map((f) => f.split('/').at(-1));
  return {
    tiled: storyIdsOf(tileKeys),
    boards,
    baselined: storyIdsOf(names),
    baselines,
    links: { docs: indexDocs(storybookIndex()), shots: shotsOf(names) },
    imports,
  };
}

/**
 * Every baselined variant with a tile, scored against its tile: variant key → the
 * board and how far apart the two draw (lib/collect/tiles.ts). Each board's export
 * is decoded once, and a board with no export is left out. Reads only committed
 * images, so it runs nothing of the checkout.
 */
function tileScores(baselines) {
  log('tile distances');
  const exported = (board) => existsSync(join(ROOT, 'designs/exports', `${board}.png`));
  const tiles = new Map(
    tracked('designs/exports/*.tiles.json').flatMap((file) => {
      const board = file.slice('designs/exports/'.length, -'.tiles.json'.length);
      // A tile map with no export is the board-incomplete gap's, not a distance.
      if (!exported(board)) return [];
      const map = readJson(join(ROOT, file));
      return Object.entries(map.tiles).map(([key, rect]) => [
        key,
        { board, rect, scale: map.scale },
      ]);
    }),
  );
  const exports = new Map();
  const exportOf = (board) => {
    if (!exports.has(board))
      exports.set(
        board,
        decodePng(readFileSync(join(ROOT, 'designs/exports', `${board}.png`))),
      );
    return exports.get(board);
  };
  const scores = new Map();
  for (const file of baselines) {
    const key = file
      .split('/')
      .at(-1)
      .replace(/\.png$/, '');
    const tile = tiles.get(key);
    if (!tile) continue;
    const drawn = cropToDesignPixels(exportOf(tile.board), tile.rect, tile.scale);
    const { distance, sizeDelta } = tileDistance(
      drawn,
      decodePng(readFileSync(join(ROOT, file))),
    );
    scores.set(key, { board: tile.board, distance, sizeDelta });
  }
  return scores;
}

/** The value with the distances of the workspace's own variants, when it is measured and has any. */
function withTileDistances(value, ws, stories, scores) {
  if (value.state !== 'measured') return value;
  const own = new Set(
    stories.filter((s) => s.file.startsWith(`${ws.path}/`)).map((s) => s.id),
  );
  const rows = tileRows(scores, own);
  return rows.length === 0 ? value : { ...value, tileDistances: rows };
}

/** The value with how much the app's pages shift, when it is measured and the stage read it. */
function withLayoutShift(value, ws, shifts) {
  const layoutShift = shifts.get(ws.path);
  if (value.state !== 'measured' || layoutShift === undefined) return value;
  return { ...value, layoutShift };
}

/** The console's two board lists: the boards it opens, from the served repository's
 *  config, and the story sample's tile maps, read as text. `null` in a checkout with
 *  no console. */
const CONSOLE_BOARDS = 'visual-diff.config.json';
const CONSOLE_TILE_MAPS = 'apps/visual-diff-ui/app/_screens/board-sample.ts';

function boardInputs(stories, leftOut) {
  const stems = tracked('designs/*.pen')
    .map((file) => file.slice('designs/'.length, -'.pen'.length))
    .filter((stem) => !stem.includes('/') && !stem.endsWith('.lib'));
  const exported = new Set(
    tracked('designs/exports').map((file) => file.slice('designs/exports/'.length)),
  );
  const tileKeys = new Map(
    [...exported]
      .filter((name) => name.endsWith('.tiles.json'))
      .map((name) => [
        name.slice(0, -'.tiles.json'.length),
        Object.keys(readJson(join(ROOT, 'designs/exports', name)).tiles),
      ]),
  );
  const source = (file) => (existsSync(join(ROOT, file)) ? readSource(file) : null);
  const boards = source(CONSOLE_BOARDS);
  const tileMaps = source(CONSOLE_TILE_MAPS);
  return {
    stems,
    exported,
    tileKeys,
    storyIds: new Set(stories.map((story) => story.id)),
    tierOwner: tierBoardsOwner(leftOut),
    console:
      boards === null || tileMaps === null
        ? null
        : {
            boards: configStems(boards, stems),
            tileMaps: listedStems(tileMaps, 'TILE_MAPS', stems),
          },
  };
}

/** The value with the workspace's boards, when it is measured and owns any. */
function withBoards(value, ws, boards) {
  if (value.state !== 'measured') return value;
  const rows = workspaceBoards(ws.path, boards);
  return rows.length === 0 ? value : { ...value, boards: rows };
}

/**
 * The value with the lines of the workspace's source that may shift a page, when it
 * is measured: read from the files alone, so with no serve entry, browser or stage.
 */
function withMayShift(value, ws) {
  if (value.state !== 'measured') return value;
  const root = within(ws.path, '');
  const files = tracked(ws.path).map((file) => file.slice(root.length));
  const read = (file) => readSource(ws.path, file);
  return { ...value, mayShift: mayShift(files, read) };
}

/**
 * Where a Next.js workspace's routes take their metadata from, read from the source of
 * its pages and layouts; `undefined` for any other workspace.
 */
function pageMetadataOf(ws) {
  if (isPython(ws) || frameworkOfWorkspace(ws) !== 'next') return undefined;
  const app = routerFiles(tracked(ws.path), ws.path, 'app');
  const read = (file) => readSource(app.at, file);
  return pageMetadata(app.files, read, app.at.slice(within(ws.path, '').length));
}

/** The value with its app's metadata, when it is measured and the app has any route. */
function withPageMetadata(value, metadata) {
  if (value.state !== 'measured' || metadata === undefined) return value;
  return { ...value, pageMetadata: metadata };
}

/** Every deployed app's Acceptance value, and the scenarios the acceptance suite runs. */
function acceptanceInputs() {
  if (DISCOVERY) return auditAcceptance();
  const features = featureCounts();
  return {
    values: acceptanceValues(features.counts, CONFIG, features.notRun),
    suite: features.suite,
  };
}

/**
 * Level 1's Acceptance: the discovered suite, its Gherkin scenarios counted from
 * the text, a Playwright or Cypress suite's spec files counted for the repository.
 */
function auditAcceptance() {
  const sources =
    DISCOVERY.acceptance.kind === 'gherkin'
      ? tracked('*.feature').map((file) => readSource(file))
      : [];
  const suite = auditSuiteCount(DISCOVERY.acceptance, sources);
  return {
    values: auditAcceptanceValues(DISCOVERY.acceptance, suite, CONFIG),
    suite,
  };
}

/**
 * Whether a feature file is in the acceptance suite: under `features/acceptance/`
 * in a checkout seeded from this one; in a discovered one that has no such
 * folder, every feature not under `local/`.
 */
function inSuite(files) {
  const seeded = (f) => f.includes('/features/acceptance/');
  if (!DISCOVERED || files.some(seeded)) return seeded;
  return (f) => !isLocalFeature(f);
}

/**
 * The lanes the checkout's Playwright configs state, or `undefined` when it has
 * none or one of them cannot be read: every scenario is then counted, as before.
 */
function bddLanes() {
  const read = tracked('*playwright*.config.*')
    .filter((file) => LANE_CONFIG.test(file))
    .map((file) => lanesIn(file, readSource(file)));
  const unknown = read.find(({ state }) => state === 'unknown');
  if (unknown) {
    log(`${unknown.config}: ${unknown.why}, so every scenario is counted, run or not`);
    return undefined;
  }
  const lanes = read.flatMap((config) => config.lanes);
  return lanes.length === 0 ? undefined : lanes;
}

/** Each feature file's scenarios: those a lane runs, or all of them with no lane read. */
function scenariosByFile(files) {
  const lanes = bddLanes();
  const notRun = [];
  const counted = files.map((file) => {
    const scenarios = scenariosOf(readSource(file));
    if (lanes === undefined) return [file, scenarios.length];
    const left = scenariosNotRun(lanes, file, scenarios);
    if (left.length > 0) notRun.push({ file, scenarios: left });
    const tags = scenarios.map((scenario) => scenario.tags);
    return [file, scenariosRun(lanes, file, tags)];
  });
  const unrun = notRun.reduce((sum, { scenarios }) => sum + scenarios.length, 0);
  if (unrun > 0) log(`${unrun} scenario(s) written that no lane runs: not counted`);
  return { counted, lanes, notRun };
}

/**
 * Whether a feature file is in the suite once the lanes are read: any a lane runs
 * but the local ones, wherever its folder. With no lane read, the folder says.
 */
const suiteRule = (files, lanes) =>
  lanes === undefined ? inSuite(files) : (file) => !isLocalFeature(file);

function featureCounts() {
  const files = DISCOVERED?.featureFiles ?? tracked('apps/e2e/features/**/*.feature');
  const unattributed = new Set(DISCOVERED?.unattributed ?? []);
  const unmapped = unmappedFeatures(files.map(featureName), CONFIG).filter(
    (name) => !unattributed.has(name),
  );
  if (unmapped.length > 0)
    fail(
      `features missing from ${ELSEWHERE ? CHECKOUT_CONFIG : 'apps/census/lib/features.ts'}: ${unmapped.join(', ')}`,
    );
  const { counted, lanes, notRun } = scenariosByFile(files);
  // By name, summed: two folders may each hold a feature of one name.
  const counts = {};
  for (const [file, count] of counted)
    counts[featureName(file)] = (counts[featureName(file)] ?? 0) + count;
  const member = suiteRule(files, lanes);
  const suite = counted
    .filter(([file]) => member(file))
    .reduce((sum, [, count]) => sum + count, 0);
  return { counts, suite, notRun };
}

/** A dimension with nothing to measure, or that this run did not measure, and why. */
const notApplicable = (dimension, reason) => ({
  dimension,
  state: 'not-applicable',
  reason,
});
const unmeasured = (dimension, reason) => ({ dimension, state: 'unmeasured', reason });

const NO_CODE = notApplicable('code', 'No code');

/** Whether the workspace tracks any code a suite would measure: Python's, in a Python workspace. */
const hasCode = (ws) =>
  tracked(ws.path).some((f) =>
    isPython(ws) ? PYTHON_FILE.test(f) : CODE_FILE.test(f) && !CONFIG_FILE.test(f),
  );

/** Code where the level runs no suite. */
function untestedCode(ws) {
  if (!hasCode(ws)) return NO_CODE;
  return unmeasured('code', `Level ${LEVEL} runs no tests`);
}

function codeDimension(ws, inputs) {
  const { runs, reports, asProcess, blocked } = inputs;
  if (!hasCode(ws)) return NO_CODE;
  const config = configOf(ws);
  if (!config) return unmeasured('code', 'No vitest config');
  if (blocked.has(ws.path))
    return unmeasured('code', `Its test prerequisite ${blocked.get(ws.path)} failed`);
  const suite = runs.get(config);
  if (!suite.measured) return unmeasured('code', `No coverage block in ${config}`);
  const summary = join(suite.dir, 'coverage-summary.json');
  if (!existsSync(summary))
    return unmeasured('code', 'The coverage run wrote no summary');
  const floor = linesFloor(readSource(config), ws.path);
  return codeValue(readJson(summary), join(ROOT, ws.path), {
    ...(floor === undefined ? {} : { floor }),
    ...fileFacts(reports, ws.path),
    asProcess: inWorkspace(asProcess, ws.path),
  });
}

/** A source file the walk from a screen story can reach. */
const MODULE_FILE = /\.(tsx|ts|mts|jsx|js|mjs)$/;

const NO_SUBJECTS = { incomplete: [], unstoried: [], routes: [] };

function visualDimension(ws, stories, sources) {
  const own = stories.filter((s) => s.file.startsWith(`${ws.path}/`));
  const parts = storyParts(own, sources.tiled, sources.baselined);
  if (UI_PACKAGES.includes(ws.path)) {
    const ui = uiVisual(
      tracked(ws.path),
      stories,
      sources.tiled,
      sources.baselined,
      sources.imports,
      sources.boards,
      sources.links,
      sources.drifted,
    );
    return {
      value: ui.value,
      subjects: { ...NO_SUBJECTS, incomplete: parts, unstoried: ui.unstoried },
    };
  }
  if (ws.path === CONFIG.storybook) {
    return {
      value: notApplicable('visual', 'Renders the stories; owns none'),
      subjects: NO_SUBJECTS,
    };
  }
  const appFiles = tracked(`${ws.path}/app`).map((f) =>
    f.slice(`${ws.path}/app/`.length),
  );
  const files = tracked(ws.path).filter((f) => f.endsWith('.tsx'));
  if (appFiles.length === 0 && files.length === 0) {
    return {
      value: notApplicable('visual', 'No components'),
      subjects: NO_SUBJECTS,
    };
  }
  const states = screenStatesOf(ws);
  const { routes: appRoutes, ...otherRouters } = states.value;
  const read = (path) => ({ path, source: readSource(path) });
  const components = appComponents(files.map(read));
  const modules = appModules(
    tracked(ws.path)
      .filter((f) => MODULE_FILE.test(f))
      .map(read),
  );
  const app = appVisual(ws.path, {
    components,
    imports: sources.imports,
    modules,
    stories,
    tiled: sources.tiled,
    boards: sources.boards,
    links: sources.links,
    baselined: sources.baselined,
    drifted: sources.drifted,
    ...(appRoutes === undefined ? {} : { routes: appRoutes }),
  });
  return {
    value: { ...app.value, ...otherRouters },
    subjects: { incomplete: parts, unstoried: app.unstoried, routes: states.routes },
  };
}

/** A Next App Router workspace's route files, relative to its `app/` (or `src/app/`). */
function appRouteFiles(ws) {
  return routerFiles(tracked(ws.path), ws.path, 'app').files;
}

/** The framework a workspace serves: discovery's word, else its package.json's dependencies. */
function frameworkOfWorkspace(ws) {
  if (ws.framework) return ws.framework;
  const file = join(ROOT, within(ws.path, 'package.json'));
  if (!existsSync(file)) return 'none';
  const pkg = readJson(file);
  return frameworkOf({ ...pkg.dependencies, ...pkg.devDependencies });
}

/** The workspace's screen states, read by the collector its framework calls for. */
function screenStatesOf(ws) {
  const framework = frameworkOfWorkspace(ws);
  const app = routerFiles(tracked(ws.path), ws.path, 'app');
  const errorBoundaries =
    framework === 'expo'
      ? new Set(app.files.filter((f) => exportsErrorBoundary(readSource(app.at, f))))
      : new Set();
  return screenStates(framework, {
    app: app.files,
    pages:
      framework === 'next' ? routerFiles(tracked(ws.path), ws.path, 'pages').files : [],
    errorBoundaries,
  });
}

/**
 * Visual where no Storybook was built, because the level builds none or the
 * repository has none: unmeasured, but a workspace's routes are still read from
 * its file names by its framework's collector, so a route with no loading, error
 * or not-found state is still a gap.
 */
function unbuiltVisual(ws) {
  // A Python workspace renders no component and has no route file a collector reads.
  if (isPython(ws))
    return {
      value: notApplicable('visual', 'No components'),
      subjects: NO_SUBJECTS,
    };
  return {
    value: unmeasured(
      'visual',
      STAGES.storybook
        ? 'The repository has no Storybook'
        : `Level ${LEVEL} builds no Storybook`,
    ),
    subjects: {
      ...NO_SUBJECTS,
      routes: screenStatesOf(ws).routes,
    },
  };
}

/** An app's Acceptance value, with the routes the suite opens when it was run for them. */
function acceptanceDimension(ws, values, visits) {
  const value = values[ws.path];
  if (value) {
    const routes = visits[ws.path];
    return value.state === 'measured' && routes ? { ...value, routes } : value;
  }
  const reason =
    ws.path === 'apps/e2e' ? 'The acceptance suite itself' : 'Not a deployed app';
  return notApplicable('acceptance', reason);
}

/** Which routes of each deployed app the acceptance suite opens (scripts/route-visits-stage.mjs). */
function suiteVisits(list) {
  if (CONFIG.visits === undefined) return {};
  const deployed = new Set(Object.values(CONFIG.apps));
  const routes = Object.fromEntries(
    list
      .filter((ws) => deployed.has(ws.path) && !isPython(ws))
      .map((ws) => {
        const { at, files } = routerFiles(tracked(ws.path), ws.path, 'app');
        const read = (file) => readFileSync(join(ROOT, at, file), 'utf8');
        const unvisitable = unvisitableRoutes(files, read);
        const own = screenStatesOf(ws).routes.map(({ route }) => route);
        return [ws.path, own.filter((route) => !unvisitable.has(route))];
      }),
  );
  return routeVisitsStage({ root: ROOT, config: CONFIG, routes, log });
}

/** A workspace's Health: fallow's for JavaScript and TypeScript, the Python tools' for Python. */
function healthDimension(ws, { reports, python }) {
  if (!isPython(ws)) return workspaceHealth(reports, ws);
  if (python.reports === undefined) return unmeasured('health', python.reason);
  return pythonWorkspaceHealth(python.reports, ws);
}

function measureWorkspaces(list, inputs) {
  const subjects = {};
  const measured = list.map((ws) => {
    const visual = inputs.storybook
      ? visualDimension(ws, inputs.stories, inputs.sources)
      : unbuiltVisual(ws);
    const metadata = pageMetadataOf(ws);
    visual.value = withLayoutShift(
      withTileDistances(
        withPageMetadata(
          withMayShift(withBoards(visual.value, ws, inputs.boards), ws),
          metadata,
        ),
        ws,
        inputs.stories,
        inputs.tileScores,
      ),
      ws,
      inputs.shifts,
    );
    subjects[ws.path] = { ...visual.subjects, pageMetadata: metadata };
    return {
      name: ws.name,
      path: ws.path,
      category: ws.category,
      dimensions: {
        code: STAGES.suites ? codeDimension(ws, inputs) : untestedCode(ws),
        visual: visual.value,
        acceptance: acceptanceDimension(ws, inputs.acceptance, inputs.visits),
        health: healthDimension(ws, inputs),
      },
    };
  });
  return { workspaces: measured, subjects };
}

/** The installed version of a package, read from the first of `froms` that depends on it. */
function versionOf(pkg, froms) {
  const manifest = froms
    .map((from) => join(ROOT, from, 'node_modules', pkg, 'package.json'))
    .find((file) => existsSync(file));
  if (!manifest) fail(`${pkg} is installed in none of: ${froms.join(', ')}`);
  return readJson(manifest).version;
}

function refuseDirtyTree() {
  if (process.argv.includes('--allow-dirty')) return;
  const dirty = git(
    'status',
    '--porcelain',
    '--',
    '.',
    ':!apps/census/measurement.json',
    ':!apps/census/history.json',
  );
  if (dirty)
    fail(
      `the tree is dirty, so HEAD is not what would be measured (pass --allow-dirty to measure anyway):\n${dirty}`,
    );
}

function readCommitted(name) {
  const path = join(DATA, name);
  return existsSync(path) ? readJson(path) : undefined;
}

function report(measurement, before) {
  const counts = gapCounts(measurement.gaps);
  log(`${measurement.gaps.length} gaps at ${measurement.commit.slice(0, 7)}`);
  for (const [kind, n] of Object.entries(counts)) log(`  ${kind.padEnd(22)} ${n}`);
  const diff = measurementDiff(before, measurement);
  log(
    `against the committed measurement: ${diff.opened.length} opened, ${diff.closed.length} closed`,
  );
  for (const id of diff.opened) log(`  + ${id}`);
  for (const id of diff.closed) log(`  - ${id}`);
  for (const id of diff.notConfirmed) log(`  ? ${id}: not confirmed, so not closed`);
  for (const id of diff.notMeasured) log(`  ? ${id}: no longer measured, so not closed`);
}

function write(measurement, history) {
  const problems = [
    ...validateMeasurement(measurement, CONFIG).map((p) => `measurement.json ${p}`),
    ...validateHistory(history).map((p) => `history.json ${p}`),
  ];
  failOn(problems, 'nothing was written;');
  writeFileSync(
    join(DATA, 'measurement.json'),
    `${JSON.stringify(measurement, null, 2)}\n`,
  );
  writeFileSync(join(DATA, 'history.json'), `${JSON.stringify(history, null, 2)}\n`);
  // Beside another checkout's numbers, what it said about itself: whoever reads
  // the two files needs its feature map, or an audit's discovery, to read them.
  if (ELSEWHERE) {
    const [name, said] = DISCOVERY
      ? ['discovery.json', DISCOVERY]
      : [CHECKOUT_CONFIG, CONFIG];
    writeFileSync(join(DATA, name), `${JSON.stringify(said, null, 2)}\n`);
    copyLook();
  }
}

/**
 * What the checkout looks like, for the app to wear over its own (lib/look.ts):
 * its design system's `tokens.css`, the `fonts.css` beside it and the woff2 they
 * name, copied under `<out>/look/` as they stand at the measured commit. They are
 * its own `packages/ui-extend`'s, or `packages/ui`'s where it has none. A
 * checkout whose tokens live in their own `packages/tokens` workspace (torn)
 * has its `tokens.css` read from there. When those tokens define no chart scale,
 * `charts.css` beside them carries one derived from the accent
 * (lib/chart-scale.ts).
 */
function copyLook() {
  const own = join(ROOT, 'packages', 'ui-extend', 'src');
  const shared = join(ROOT, 'packages', 'ui', 'src');
  const from = existsSync(join(own, 'fonts.css')) ? own : shared;
  const to = join(DATA, 'look');
  rmSync(to, { recursive: true, force: true });
  const fonts = join(from, 'fonts');
  const faces = existsSync(fonts)
    ? readdirSync(fonts)
        .filter((name) => name.endsWith('.woff2'))
        .map((name) => `fonts/${name}`)
    : [];
  const tokens = [
    join(own, 'tokens.css'),
    join(shared, 'tokens.css'),
    join(ROOT, 'packages', 'tokens', 'tokens.css'),
  ];
  const sources = new Map([
    ['tokens.css', tokens.find((file) => existsSync(file))],
    ...['fonts.css', ...faces].map((file) => [file, join(from, file)]),
  ]);
  const files = [...sources].filter(([, source]) => source && existsSync(source));
  if (files.length === 0) return;
  mkdirSync(join(to, 'fonts'), { recursive: true });
  for (const [file, source] of files) writeFileSync(join(to, file), readFileSync(source));
  const tokensCss = sources.get('tokens.css');
  const charts = tokensCss ? chartScaleCss(readFileSync(tokensCss, 'utf8')) : null;
  if (charts !== null) writeFileSync(join(to, 'charts.css'), charts);
}

/**
 * The tools' versions: this repository names its fallow, another checkout has its
 * own installed. An audit installs nothing, and runs only the fallow named above.
 */
function toolVersions(list, python) {
  if (DISCOVERY)
    return {
      ...(list.some((ws) => !isPython(ws)) ? { fallow: FALLOW_VERSION } : {}),
      ...(python?.reports === undefined ? {} : PYTHON_TOOLS),
      node: process.versions.node,
    };
  const anywhere = list.map((ws) => ws.path);
  return {
    vitest: versionOf('vitest', ['apps/census', ...anywhere]),
    fallow: ELSEWHERE ? versionOf('fallow', ['.']) : FALLOW_VERSION,
    ...(CONFIG.storybook === null
      ? {}
      : { storybook: versionOf('storybook', [CONFIG.storybook]) }),
    node: process.versions.node,
  };
}

/** What a stage the plan turns off leaves for the stages after it. */
const NO_SOURCES = {
  tiled: new Set(),
  boards: new Map(),
  baselined: new Set(),
  baselines: [],
  links: { docs: new Set(), shots: new Map() },
  imports: new Map(),
};

/** An audit's level and what its discovery said; nothing outside audit mode. */
const auditFields = (generated) =>
  DISCOVERY
    ? {
        level: LEVEL,
        audit: {
          repo: DISCOVERY.repo,
          commit: DISCOVERY.commit,
          missing: DISCOVERY.missing,
          generated: { files: generated.files.size, lines: generated.lines },
        },
      }
    : {};

/** What the audit gap kinds read; without a level, deriveGaps files none of them. */
const auditGaps = (reports) => ({
  level: DISCOVERY ? LEVEL : undefined,
  reports,
  suite: DISCOVERY?.acceptance.kind !== 'none',
});

/** Outside an audit, nothing is set aside as generated. */
const NO_GENERATED = { files: new Set(), lines: 0 };

/** What a run whose level leaves the layout shift stage out has of it. */
const NO_SHIFTS = { shifts: new Map() };

export function main() {
  target();
  refuseDirtyTree();
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const { list, leftOut } = measurable();
  const acceptance = acceptanceInputs();
  const blocked = STAGES.prerequisites ? runPrerequisites(list) : new Map();
  const runs = STAGES.suites ? runSuites(list, blocked, leftOut) : new Map();
  const asProcess = STAGES.processRuns ? processRuns() : new Set();
  const coverage = STAGES.fallowCoverage ? mergeCoverage(runs) : undefined;
  // What a framework or a CLI loads by convention is not dead, though nothing imports it.
  const loads = conventionLoads(tracked('.'), readTracked);
  // An audit sets a tool's output aside: nobody can act on it by hand.
  const generated = DISCOVERY ? generatedFiles(tracked('.'), readTracked) : NO_GENERATED;
  const accepted = list.some((ws) => !isPython(ws))
    ? acceptedReports(fallowReports(coverage))
    : undefined;
  const reports = accepted
    ? withoutGenerated(
        withoutConventionLoads(withoutWorkspaces(accepted.reports, leftOut), loads),
        generated,
      )
    : undefined;
  const python = list.some(isPython) ? pythonReports(list, loads, generated) : undefined;
  const findings = withPythonFindings(reports, python?.reports);
  // A checkout with no Storybook (`storybook: null`) builds none: its visual is read as level 1's.
  const storybook = STAGES.storybook && CONFIG.storybook !== null;
  const before = readCommitted('measurement.json');
  // Before the Storybook build: a build on disk changes what the console draws.
  const layoutShift = STAGES.layoutShift
    ? layoutShiftStage({ root: ROOT, out: OUT, config: CONFIG, before, log })
    : NO_SHIFTS;
  const stories = storybook ? storybookStories() : [];
  const visual = storybook ? visualSources() : NO_SOURCES;
  const scores = storybook ? tileScores(visual.baselines) : new Map();
  const sources = { ...visual, drifted: driftedStories(scores) };
  const measured = measureWorkspaces(list, {
    runs,
    blocked,
    asProcess,
    reports,
    python,
    storybook,
    stories,
    sources,
    boards: storybook ? boardInputs(stories, leftOut) : null,
    tileScores: scores,
    shifts: layoutShift.shifts,
    acceptance: acceptance.values,
    visits: STAGES.routeVisits ? suiteVisits(list) : {},
  });
  const checkout = { tracked: tracked('.'), read: readTracked };
  const measurement = {
    schema: 1,
    repo: CONFIG.repo,
    commit: git('rev-parse', 'HEAD'),
    measuredAt: new Date().toISOString(),
    tools: toolVersions(list, python),
    pyramid: {
      unit: [...runs.values()].reduce((sum, r) => sum + r.tests, 0),
      visual: sources.baselines.length,
      acceptance: acceptance.suite,
      ...vitestKinds(runs),
    },
    health: {
      ...withPythonHealth(
        reports && repositoryHealth(reports, checkout),
        python?.reports,
      ),
      ...acceptedField(accepted?.explained ?? [], leftOut),
      deadCode: deadCode(reports?.dead, python?.reports, checkout),
    },
    workspaces: measured.workspaces,
    ...(leftOut.length > 0 && { leftOut }),
    gaps: deriveGaps(measured.workspaces, measured.subjects, CONFIG, auditGaps(findings)),
    ...auditFields(generated),
  };
  const overCeiling = findings.complexity.findings.filter((f) => f.cognitive > 20).length;
  const point = historyPoint(
    measurement,
    { dupPct: reports?.health.vital_signs.duplication_pct, overCeiling },
    CONFIG,
  );
  write(measurement, withPoint(readCommitted('history.json'), point));
  report(measurement, before);
  if (layoutShift.lastLine) log(layoutShift.lastLine);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main();
