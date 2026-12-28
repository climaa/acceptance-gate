// The vitest suites: what must run before one, one run of each, and what they leave behind.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  NO_VITEST,
  SUITE_MINUTES,
  suiteFailure,
  unrunnableSuite,
  vitestBin,
} from '../../lib/audit-container.ts';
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

/**
 * What this repository's configs state and an audited one's may not: coverage on,
 * which many turn on from a script's flag, and written though a test failed.
 */
const AUDITED_COVERAGE = ['--coverage.enabled=true', '--coverage.reportOnFailure=true'];

/**
 * An audited suite, inside the audit container: the vitest its install laid out,
 * stopped past its timeout. A suite whose tests fail still reports; one that
 * wrote no report, or ran too long, is why its Code is unmeasured.
 */
function auditedSuite(ctx, args, cwd, out) {
  const bin = vitestBin(cwd, ctx.root, existsSync);
  if (!bin) return NO_VITEST;
  const result = spawn(
    ctx,
    bin,
    ['run', ...args],
    cwd,
    { NODE_V8_COVERAGE: ctx.children },
    { timeout: SUITE_MINUTES * 60_000, killSignal: 'SIGKILL' },
  );
  const failure = suiteFailure({
    timedOut: result.error?.code === 'ETIMEDOUT',
    status: result.status,
    reported: existsSync(join(out, 'tests.json')),
  });
  if (failure) log(exited(`vitest in ${cwd}`, result));
  return failure;
}

/** This repository's suite, or a seeded checkout's: one that exits non-zero stops the run. */
function ownSuite(ctx, args, cwd) {
  run(ctx, 'pnpm', ['exec', 'vitest', 'run', ...args], cwd, {
    env: { NODE_V8_COVERAGE: ctx.children },
  });
  return undefined;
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
        ...(ctx.discovery ? AUDITED_COVERAGE : []),
      ]
    : ['--coverage.enabled=false'];
  log(`vitest ${config}${measured ? ' (coverage)' : ''}`);
  const args = [
    ...(shared ? ['--config', config] : []),
    ...coverage,
    '--reporter=json',
    `--outputFile=${join(out, 'tests.json')}`,
  ];
  const cwd = shared ? ctx.root : join(ctx.root, dirname(config));
  const failure = ctx.discovery
    ? auditedSuite(ctx, args, cwd, out)
    : ownSuite(ctx, args, cwd);
  if (failure) return { measured, tests: 0, failure, dir: out, config };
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
  // An audit whose install failed has nothing to run its suites with.
  if (ctx.installFailed) return runs;
  // An audit runs vitest alone: a workspace the discovery gave another runner is left as it is.
  const runnable = (ws) =>
    !ctx.discovery || !unrunnableSuite(ctx.discovery.tests, ws.path);
  for (const ws of list.filter(runnable)) {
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

/**
 * Every measured suite's coverage map in one file: fallow takes a single
 * `--coverage`. `undefined` when no suite left one, so fallow estimates rather
 * than reading every function as untested.
 */
export function mergeCoverage(ctx, runs) {
  const merged = {};
  const files = [...runs.values()]
    .filter((r) => r.measured)
    .map((r) => join(r.dir, 'coverage-final.json'))
    .filter((file) => existsSync(file));
  if (files.length === 0) return undefined;
  for (const file of files) Object.assign(merged, readJson(file));
  const path = join(ctx.out, 'coverage-final.json');
  writeFileSync(path, JSON.stringify(merged));
  return path;
}
