// @ts-check
//
// CRAP gate. Scores every function census measures with fallow, using the
// coverage maps the gate's `test` and `sandcastle` checks just wrote, and fails
// when a function at CRAP 30 or more is not on the frozen list, when a listed
// function scores above its frozen value, or when the coverage is not real.
//
// CRAP = CC² × (1 − coverage)³ + CC: a complex function is only safe to change
// when tests cover it. The threshold is the one census counts (`crapOver30`), so
// the gate and the census page name the same functions.
//
// The frozen list, scripts/gate/crap-frozen.json, holds the offenders that
// predate the gate, each with its CRAP when it was frozen. A listed function may
// go down, never up. A missing list is an empty one, so every offender is new.
//
// The core's own offenders (`scripts/`, the orchestrator, the skill) are listed apart,
// in crap-frozen-core.json, which travels with the core: a project that copies those
// files cannot change them, so it could neither cover such a function nor list it.
//
// Coverage that is not real fails loud instead of passing: with no map, fallow
// estimates coverage from the import graph, and a gate scored on that estimate
// would pass or fail for reasons no test explains.
//
// The maps are merged here because fallow takes one `--coverage`. Each key is an
// absolute path, and a turbo cache hit restores a map written by another
// checkout of this repository, whose paths fallow would not match. So every key
// is moved onto this checkout's root before fallow sees it. A JSON module a test
// imports is in the map too, since v8 records every module it loads, and fallow
// analyses no JSON: such an entry would count as a file of the map fallow did not
// match, so it is dropped here, as data and not code.
//
// `--freeze` writes the frozen lists from the same score, each value rounded up
// to one decimal. Once the list exists it only shrinks: a run may lower a value
// or drop an entry whose function fell under 30, and is refused, writing
// nothing, when it would add an entry or raise a value. The list is written by
// this command only, never by hand, so the gate cannot be loosened by an edit.
//
//   node scripts/crap-gate.mjs [--freeze]
//
// Exit 0: every function under 30, or on the list at or under its value; with
// --freeze, the list written. 1: a new or risen function, or no real coverage.
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WORKSPACE_PARENTS } from './gate/project.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const MAX_CRAP = 30;

/** The frozen offenders that are this repository's own. */
export const FROZEN_FILE = 'scripts/gate/crap-frozen.json';

/** The core's, the same in every project that copies it. */
export const CORE_FROZEN_FILE = 'scripts/gate/crap-frozen-core.json';

const CORE = /^(scripts|\.sandcastle|\.claude\/skills\/pixel-perfect-session)\//;

/** Which list holds the function at `path`. @param {string} path */
const listFor = (path) => (CORE.test(path) ? CORE_FROZEN_FILE : FROZEN_FILE);

/** What census measures: its workspaces and the pseudo-workspaces its shared config covers. */
export const SCOPE = [
  ...WORKSPACE_PARENTS.map((parent) => `${parent}/`),
  'scripts/',
  'tools/',
  '.sandcastle/',
  '.claude/skills/pixel-perfect-session/',
];

/** The configs that make a directory a suite: the root's hermetic one, a workspace's own. */
const ROOT_CONFIG = 'vitest.sandcastle.config.mts';
const CONFIG_NAMES = [
  'vitest.config.mts',
  'vitest.config.ts',
  'vitest.config.mjs',
  'vitest.config.js',
];

const MAP = join('coverage', 'coverage-final.json');

/** Files a map may carry that fallow analyses none of: data a test imports, not code. */
const UNSCORED = /\.json$/;

const REMEDY =
  '  Cover these functions with tests first; if one still scores 30 or more, ' +
  'extract helpers until it does not.';

/**
 * @typedef {{ dir: string, file: string }} CoverageMap  `dir` is the suite's
 *   directory relative to the root, '' for the root's own suite.
 * @typedef {{ path: string, name: string, line: number, cyclomatic: number,
 *   crap?: number, coverage_source?: string }} Finding
 * @typedef {{ path: string, name: string, crap: number }} FrozenEntry
 * @typedef {{ finding: Finding, frozen: number | null }} Failure
 */

/**
 * The workspace directories under `root`, relative to it.
 *
 * @param {string} root
 * @returns {string[]}
 */
function workspaceDirs(root) {
  return WORKSPACE_PARENTS.filter((parent) => existsSync(join(root, parent))).flatMap(
    (parent) =>
      readdirSync(join(root, parent))
        .sort()
        .map((name) => `${parent}/${name}`),
  );
}

/**
 * Every vitest suite under `root`, with where its coverage map is written: the
 * root's own suite and each workspace with a config.
 *
 * @param {string} root
 * @returns {CoverageMap[]}
 */
export function suites(root) {
  const own = existsSync(join(root, ROOT_CONFIG)) ? [''] : [];
  const workspaces = workspaceDirs(root).filter((dir) =>
    CONFIG_NAMES.some((name) => existsSync(join(root, dir, name))),
  );
  return [...own, ...workspaces].map((dir) => ({ dir, file: join(root, dir, MAP) }));
}

/**
 * `key`, an absolute path some checkout wrote, as the same file under `root`:
 * the longest tail of it that exists there and lies in the suite's directory.
 * Null when no tail does, a file this checkout no longer has.
 *
 * @param {string} key
 * @param {string} root
 * @param {string} dir
 * @returns {string | null}
 */
export function rebase(key, root, dir) {
  const parts = key.split(/[\\/]/).filter(Boolean);
  const prefix = dir === '' ? '' : `${dir}/`;
  for (let i = 0; i < parts.length; i++) {
    const tail = parts.slice(i).join('/');
    if (tail.startsWith(prefix) && existsSync(join(root, tail))) return join(root, tail);
  }
  return null;
}

/**
 * One coverage map of every file in `maps` fallow can score, each keyed by its
 * path under `root`.
 *
 * @param {CoverageMap[]} maps
 * @param {string} root
 * @returns {Record<string, { path: string }>}
 */
export function mergeMaps(maps, root) {
  /** @type {Record<string, { path: string }>} */
  const merged = {};
  for (const map of maps) {
    const entries = Object.entries(JSON.parse(readFileSync(map.file, 'utf8')));
    for (const [key, entry] of entries) {
      if (UNSCORED.test(key)) continue;
      const path = rebase(key, root, map.dir);
      if (path !== null) merged[path] = { ...entry, path };
    }
  }
  return merged;
}

/**
 * Why fallow's summary shows it did not read every file of the map; null when it did.
 *
 * @param {Record<string, unknown>} summary
 * @returns {string | null}
 */
function matchProblem(summary) {
  const matched = Number(summary.istanbul_files_matched ?? 0);
  const total = Number(summary.istanbul_files_total ?? 0);
  if (summary.coverage_model !== 'istanbul' || matched === 0)
    return 'fallow matched no file of the coverage map, so every score is an estimate';
  if (matched < total)
    return `fallow matched ${matched} of the ${total} files in the coverage map; the rest are scored on an estimate`;
  return null;
}

/**
 * Why fallow's `report` was not scored on real coverage; null when it was.
 *
 * A finding in a file no suite loads, a Playwright step or a snippet pasted into
 * Pencil, is always an estimate and says nothing about the map. Only those may be
 * left once every measured function is covered.
 *
 * @param {{ summary?: Record<string, unknown>, findings?: Finding[] }} report
 * @param {ReadonlySet<string>} mapped  The paths the coverage map holds, from the root.
 * @returns {string | null}
 */
export function coverageProblem(report, mapped) {
  const scored = (report.findings ?? []).filter(
    (f) => f.crap !== undefined && mapped.has(f.path),
  );
  const estimated =
    scored.length > 0 && scored.every((f) => f.coverage_source === 'estimated');
  return (
    matchProblem(report.summary ?? {}) ??
    (estimated
      ? 'every CRAP finding in a file the coverage map holds is scored on an estimate'
      : null)
  );
}

/**
 * The findings in census's scope that score at or above the threshold.
 *
 * @param {{ findings?: Finding[] }} report
 * @returns {Finding[]}
 */
export function offenders(report) {
  return (report.findings ?? []).filter(
    (f) =>
      (f.crap ?? 0) >= MAX_CRAP &&
      SCOPE.some((prefix) => (f.path ?? '').startsWith(prefix)),
  );
}

/** @param {{ path: string, name: string }} f */
const keyOf = (f) => `${f.path}#${f.name}`;

/**
 * Each frozen entry's value, by its key.
 *
 * @param {FrozenEntry[]} frozen
 * @returns {Map<string, number>}
 */
const limitsOf = (frozen) => new Map(frozen.map((entry) => [keyOf(entry), entry.crap]));

/**
 * Each offender that is not on the frozen list, or scores above its frozen value.
 *
 * @param {Finding[]} found
 * @param {FrozenEntry[]} frozen
 * @returns {Failure[]}
 */
export function judge(found, frozen) {
  const limits = limitsOf(frozen);
  return found
    .map((finding) => ({ finding, frozen: limits.get(keyOf(finding)) ?? null }))
    .filter(({ finding, frozen }) => frozen === null || (finding.crap ?? 0) > frozen)
    .sort((a, b) => (b.finding.crap ?? 0) - (a.finding.crap ?? 0));
}

/**
 * The coverage fallow scored `f` with, in percent, recovered from its CRAP and
 * cyclomatic complexity: fallow reports the score, not the coverage it used.
 *
 * @param {Finding} f
 * @returns {number}
 */
export function coverageOf(f) {
  const cc = f.cyclomatic;
  const uncovered = Math.cbrt(Math.max(0, (f.crap ?? cc) - cc) / (cc * cc));
  return Math.round(100 * Math.max(0, 1 - uncovered));
}

/**
 * The lines a failing run prints: one per function, then the remedy.
 *
 * @param {Failure[]} failures
 * @returns {string[]}
 */
export function failureLines(failures) {
  const lines = failures.map(({ finding: f, frozen }) => {
    const estimated = f.coverage_source === 'estimated' ? ' (estimated)' : '';
    const limit = frozen === null ? 'not on the frozen list' : `frozen at ${frozen}`;
    return `    CRAP ${f.crap}  coverage ${coverageOf(f)}%${estimated}  ${limit}  ${f.name}  (${f.path}:${f.line})`;
  });
  return [
    `✗ CRAP ${MAX_CRAP} exceeded by ${failures.length} function(s) new to it or above their frozen value`,
    ...lines,
    REMEDY,
  ];
}

/**
 * `crap` rounded up to one decimal, so a frozen value never sits under the
 * score it was frozen from. The epsilon keeps 116.3, stored as 116.30000000000001
 * once multiplied, from rounding up to 116.4.
 *
 * @param {number} crap
 * @returns {number}
 */
export function roundUp(crap) {
  return Math.ceil(Math.round(crap * 1e6) / 1e5) / 10;
}

/** @param {FrozenEntry} a @param {FrozenEntry} b */
function byKey(a, b) {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return 0;
}

/**
 * The list `found` freezes to, and each entry the existing list `frozen` would
 * have to add or raise to hold it. `frozen` is null when no list exists yet, so
 * the first list takes every offender. Two functions with one path and name
 * share an entry at the worse score, the one the gate compares both against.
 *
 * @param {Finding[]} found
 * @param {FrozenEntry[] | null} frozen
 * @returns {{ list: FrozenEntry[], refused: { entry: FrozenEntry, frozen: number | null }[] }}
 */
export function freezeList(found, frozen) {
  /** @type {Map<string, FrozenEntry>} */
  const entries = new Map();
  for (const f of found) {
    const entry = { path: f.path, name: f.name, crap: roundUp(f.crap ?? 0) };
    const seen = entries.get(keyOf(entry));
    if (!seen || entry.crap > seen.crap) entries.set(keyOf(entry), entry);
  }
  const list = [...entries.values()].sort(byKey);
  if (frozen === null) return { list, refused: [] };
  const limits = limitsOf(frozen);
  const refused = list
    .map((entry) => ({ entry, frozen: limits.get(keyOf(entry)) ?? null }))
    .filter(({ entry, frozen }) => frozen === null || entry.crap > frozen);
  return { list, refused };
}

/**
 * The lines a refused `--freeze` prints: one per function, then what it may do.
 *
 * @param {{ entry: FrozenEntry, frozen: number | null }[]} refused
 * @returns {string[]}
 */
export function freezeLines(refused) {
  const lines = refused.map(({ entry: e, frozen }) =>
    frozen === null
      ? `    add  ${e.name}  (${e.path}) at CRAP ${e.crap}, not on the list`
      : `    raise  ${e.name}  (${e.path}) from ${frozen} to ${e.crap}`,
  );
  return [
    `✗ crap --freeze refused: the frozen list only shrinks, and ${refused.length} function(s) would grow it`,
    ...lines,
    `  The frozen list is unchanged. --freeze may lower a value or drop an entry, never add or raise one; cover these functions with tests instead.`,
  ];
}

/**
 * Writes the list `found` freezes to over the one at `root`, each entry to the file
 * that holds it, unless it would grow it. Prints the verdict and returns the exit code.
 *
 * @param {string} root
 * @param {Finding[]} found
 * @returns {0 | 1}
 */
function freeze(root, found) {
  const files = [FROZEN_FILE, CORE_FROZEN_FILE];
  const frozen = files.some((file) => existsSync(join(root, file)))
    ? readFrozen(root)
    : null;
  const { list, refused } = freezeList(found, frozen);
  if (refused.length > 0) {
    for (const line of freezeLines(refused)) console.error(line);
    return 1;
  }
  for (const file of files) {
    const held = list.filter(({ path }) => listFor(path) === file);
    writeFileSync(join(root, file), `${JSON.stringify(held, null, 2)}\n`);
  }
  const was = frozen === null ? 'none' : String(frozen.length);
  console.log(
    `✓ crap --freeze wrote ${files.join(' and ')}: ${list.length} function(s), was ${was}.`,
  );
  return 0;
}

/**
 * The frozen list at `root`, both files as one; a file that does not exist is empty.
 *
 * @param {string} root
 * @returns {FrozenEntry[]}
 */
export function readFrozen(root) {
  return [FROZEN_FILE, CORE_FROZEN_FILE]
    .map((file) => join(root, file))
    .filter((file) => existsSync(file))
    .flatMap((file) => JSON.parse(readFileSync(file, 'utf8')));
}

/**
 * `fallow health` on `coverage`, as fallow's JSON text. fallow exits 1 whenever
 * it has findings of its own; that is not this gate, so its stdout is kept.
 *
 * @param {string} root
 * @param {string} coverage
 * @returns {string}
 */
function runFallow(root, coverage) {
  const args = [
    'exec',
    'fallow',
    'health',
    '--coverage',
    coverage,
    '--max-crap',
    String(MAX_CRAP),
    '--format',
    'json',
  ];
  try {
    return execFileSync('pnpm', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (err) {
    const stdout = /** @type {{ stdout?: Buffer | string }} */ (err).stdout;
    if (stdout) return stdout.toString();
    throw err;
  }
}

/**
 * fallow's report on `maps`, merged into one file under `root`, and the paths it holds.
 *
 * @param {string} root
 * @param {CoverageMap[]} maps
 * @param {(root: string, coverage: string) => string} fallow
 */
function score(root, maps, fallow) {
  const dir = mkdtempSync(join(tmpdir(), 'crap-gate-'));
  try {
    const coverage = join(dir, 'coverage-final.json');
    const merged = mergeMaps(maps, root);
    writeFileSync(coverage, JSON.stringify(merged));
    const mapped = new Set(
      Object.keys(merged).map((path) => relative(root, path).split(sep).join('/')),
    );
    return { report: JSON.parse(fallow(root, coverage)), mapped };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Why the suites under `root` left too little coverage to score; null when each left its map.
 *
 * @param {CoverageMap[]} all
 * @returns {string | null}
 */
export function mapsProblem(all) {
  if (all.length === 0) return 'no vitest suite found, so there is no coverage map';
  const missing = all.filter((suite) => !existsSync(suite.file));
  if (missing.length === 0) return null;
  const names = missing.map((suite) => join(suite.dir || '.', MAP)).join(', ');
  return `no coverage map from ${missing.length} of ${all.length} suite(s): ${names}`;
}

/**
 * The gate, or with `freeze` the list's writer. Prints its verdict and returns
 * the exit code.
 *
 * @param {{ root?: string, fallow?: (root: string, coverage: string) => string, freeze?: boolean }} [options]
 * @returns {0 | 1}
 */
export function main({ root = ROOT, fallow = runFallow, freeze: freezing = false } = {}) {
  const all = suites(root);
  const missing = mapsProblem(all);
  if (missing !== null) {
    console.error(
      `✗ crap: ${missing}. Run the suites first: pnpm turbo run test && pnpm test:sandcastle.`,
    );
    return 1;
  }
  const { report, mapped } = score(root, all, fallow);
  const problem = coverageProblem(report, mapped);
  if (problem !== null) {
    console.error(
      `✗ crap: ${problem}. Re-run the suites so each leaves its coverage map.`,
    );
    return 1;
  }
  const found = offenders(report);
  if (freezing) return freeze(root, found);
  const failures = judge(found, readFrozen(root));
  if (failures.length > 0) {
    for (const line of failureLines(failures)) console.error(line);
    return 1;
  }
  console.log(
    `✓ crap OK — ${found.length} function(s) at CRAP ${MAX_CRAP} or more, each on the frozen list at or under its value.`,
  );
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exit(main({ freeze: process.argv.includes('--freeze') }));
