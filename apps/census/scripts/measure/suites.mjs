// The vitest suites: what must run before one, one run of each, and what they leave behind.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { measuresCoverage } from '../../lib/collect/code.ts';
import { ownTests } from '../../lib/collect/left-out.ts';
import { testPrerequisites } from '../../lib/collect/prerequisites.ts';
import { testedAsProcess } from '../../lib/collect/process.ts';
import { sumKinds, testKinds } from '../../lib/collect/test-kinds.ts';
import { exited, log, readIfAny, readJson, run, spawn } from './io.mjs';
import { configOf } from './workspaces.mjs';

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
export function vitestKinds(runs) {
  const kinds = [...runs.values()].map((r) => r.kinds);
  return kinds.length > 0 && kinds.every((k) => k !== undefined)
    ? { vitest: sumKinds(kinds) }
    : {};
}

/** One suite run: coverage into `.census/<dir>` when the config measures it, test totals always. */
function runSuite(ctx, config, dir, leftOut) {
  const measured = measuresCoverage(config, (path) => ctx.readTracked(path) ?? '');
  const out = join(ctx.out, dir);
  const shared = config === ctx.config.sharedVitestConfig;
  const coverage = measured
    ? [
        '--coverage.reporter=json-summary',
        '--coverage.reporter=json',
        `--coverage.reportsDirectory=${out}`,
      ]
    : ['--coverage.enabled=false'];
  log(`vitest ${config}${measured ? ' (coverage)' : ''}`);
  run(
    ctx,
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
    shared ? ctx.root : join(ctx.root, dirname(config)),
    { env: { NODE_V8_COVERAGE: ctx.children } },
  );
  const report = ownTests(readJson(join(out, 'tests.json')), leftOut, ctx.root);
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
export function runPrerequisites(ctx, list) {
  const blocked = new Map();
  if (!ctx.elsewhere) return blocked;
  const dry = JSON.parse(
    run(ctx, 'pnpm', ['exec', 'turbo', 'run', 'test', '--dry=json']),
  );
  const passed = new Map();
  for (const ws of list.filter((w) => configOf(ctx, w))) {
    for (const task of testPrerequisites(dry, ws.name)) {
      if (!passed.has(task)) passed.set(task, prerequisite(ctx, task));
      if (passed.get(task)) continue;
      log(`${ws.path} is unmeasured: its test prerequisite ${task} failed`);
      blocked.set(ws.path, task);
      break;
    }
  }
  return blocked;
}

/** Run one prerequisite through turbo; whether it passed, logging what it printed when not. */
function prerequisite(ctx, task) {
  log(`turbo ${task}`);
  const result = spawn(ctx, 'pnpm', [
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

export function runSuites(ctx, list, blocked, leftOut) {
  const runs = new Map();
  for (const ws of list) {
    const config = configOf(ctx, ws);
    if (config && !blocked.has(ws.path) && !runs.has(config))
      runs.set(config, runSuite(ctx, config, config.replaceAll('/', '_'), leftOut));
  }
  return runs;
}

export const CODE_FILE = /\.(ts|tsx|mts|mjs|js|cjs)$/;

/**
 * The repo-relative code files some suite's child process loaded. Read once every
 * suite is done; a file a killed process left half-written is skipped by the lib.
 */
export function processRuns(ctx) {
  const texts = existsSync(ctx.children)
    ? readdirSync(ctx.children)
        .filter((name) => name.endsWith('.json'))
        .map((name) => readFileSync(join(ctx.children, name), 'utf8'))
    : [];
  return testedAsProcess(
    texts,
    ctx.tracked('.').filter((f) => CODE_FILE.test(f)),
  );
}

/** Every measured suite's coverage map in one file: fallow takes a single `--coverage`. */
export function mergeCoverage(ctx, runs) {
  const merged = {};
  for (const r of runs.values()) {
    const file = join(r.dir, 'coverage-final.json');
    if (r.measured && existsSync(file)) Object.assign(merged, readJson(file));
  }
  const path = join(ctx.out, 'coverage-final.json');
  writeFileSync(path, JSON.stringify(merged));
  return path;
}
