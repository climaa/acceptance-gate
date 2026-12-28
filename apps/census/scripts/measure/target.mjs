// Which checkout a run measures, where it writes, and what the checkout says about
// itself: the flags and the config, read once into the `ctx` every stage is handed.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { insideAuditContainer } from '../../lib/audit-container.ts';
import { routeStates } from '../../lib/collect/routes.ts';
import {
  CHECKOUT_CONFIG,
  DEFAULT_CONFIG,
  configFromDiscovery,
  configProblems,
  parseOverrides,
  readConfig,
  readDiscovery,
  statesEveryField,
} from '../../lib/config.ts';
import { detectConfig } from '../../lib/detect.ts';
import { discover, githubRepo } from '../../lib/discover.ts';
import { featureName } from '../../lib/features.ts';
import { LEVELS, stagesFor } from '../../lib/stages.ts';
import { BIG, fail, failOn, log, readIfAny, readJson, readJsonOrFail } from './io.mjs';
import { appRouteFiles, isPython } from './workspaces.mjs';

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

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

/**
 * Where a level that runs the repository runs it: on the host, level 2 only
 * starts the audit container (measure/audit-container.mjs); inside it, census
 * measures, told by the host why the install failed when it did.
 */
function containerFields(level) {
  const inside = insideAuditContainer(process.env, existsSync);
  return {
    container: level >= 2 && !inside,
    inContainer: inside,
    installFailed: inside ? (flagValue('--install-failed', 'a sentence') ?? null) : null,
  };
}

/** Audit mode: the level's plan, or exit 2 refusing it; then the discovery, or exit naming every problem. */
function enterAudit({ config, level }) {
  const plan = stagesFor(level, true);
  if ('refusal' in plan) fail(plan.refusal, 2);
  if (!existsSync(config)) fail(`--config ${config} does not exist`);
  const read = readDiscovery(readJsonOrFail(config));
  failOn(read.problems, `${config} has`);
  return {
    discovery: read.discovery,
    discoveryFile: config,
    config: configFromDiscovery(read.discovery),
    level,
    stages: plan,
    ...containerFields(level),
  };
}

/** What the config's rules ask of the checkout, given its `.feature` files. */
const checkoutFacts = (ctx, featureFiles) => ({
  has: (path) => existsSync(join(ctx.root, path)),
  featureNames: featureFiles.map(featureName),
  routes: (path) => routeStates(appRouteFiles(ctx, { path })).map((r) => r.route),
  tracks: (path) => ctx.tracked(path).length > 0,
});

/**
 * This repository's config: the constants, with its apps' serve entries laid over
 * them from a file of their own (lib/config.ts, `serve`); or exit naming every problem.
 */
function ownConfig(ctx) {
  const file = join(ctx.data, 'serve.json');
  let serve;
  try {
    serve = readJson(file);
  } catch (error) {
    fail(`${file} cannot be read: ${error.message}`);
  }
  const read = readConfig(
    { ...DEFAULT_CONFIG, serve },
    checkoutFacts(ctx, ctx.tracked('apps/e2e/features/**/*.feature')),
  );
  failOn(read.problems, `this repository's config, with ${file}, has`);
  return { config: read.config };
}

/**
 * The checkout's config: its own `census.config.json` when that states every
 * field, else what its tracked files say with whatever the file states laid over
 * it (lib/detect.ts); or exit naming every problem.
 */
function checkoutConfig(ctx) {
  const file = join(ctx.root, CHECKOUT_CONFIG);
  const present = existsSync(file);
  const value = present ? readJsonOrFail(file) : {};
  if (!present || !statesEveryField(value))
    return discoveredConfig(ctx, file, present, value);
  const read = readConfig(
    value,
    checkoutFacts(ctx, ctx.tracked('apps/e2e/features/**/*.feature')),
  );
  failOn(read.problems, `${file} has`);
  return { config: read.config };
}

/** A git answer, or `null` when git has none (a checkout with no origin). */
function gitOrNull(ctx, ...args) {
  try {
    return ctx.git(...args);
  } catch {
    return null;
  }
}

/** What census:discover would say about the checkout, read in place; or exit 2 out of scope. */
function discoverCheckout(ctx) {
  const found = discover(
    { files: ctx.tracked('.'), read: (file) => ctx.readTracked(file) ?? null },
    {
      repo: githubRepo(gitOrNull(ctx, 'remote', 'get-url', 'origin')),
      commit: ctx.git('rev-parse', 'HEAD'),
    },
  );
  if ('outOfScope' in found) fail(`out of scope: ${found.outOfScope}`, 2);
  return found;
}

/**
 * The config discovered from the checkout's files, the fields `value` states laid
 * over it, and what it was discovered from (`ctx.discovered`).
 */
function discoveredConfig(ctx, file, present, value) {
  const stated = parseOverrides(value);
  failOn(stated.problems, `${file} has`);
  const discovery = discoverCheckout(ctx);
  const featureFiles = ctx.tracked('*.feature');
  const detected = detectConfig(discovery, featureFiles, stated.overrides);
  const problems =
    detected.problems ??
    configProblems(detected.config, checkoutFacts(ctx, featureFiles), {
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
  return {
    config,
    discovered: {
      featureFiles,
      unattributed,
      workspaces: discovery.workspaces.filter((ws) => !isPython(ws)),
    },
  };
}

/**
 * git as a reader: it takes no lock, or `status` would rewrite the checkout's index,
 * and starts no file monitor that the checkout's own config names.
 */
const READ_ONLY_GIT = {
  GIT_OPTIONAL_LOCKS: '0',
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'core.fsmonitor',
  GIT_CONFIG_VALUE_0: 'false',
};

/** The checkout at `root`, written about under `data`: its paths, and how its files are read. */
function checkoutAt(root, data, out) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: BIG,
      env: { ...process.env, ...READ_ONLY_GIT },
    }).trim();
  return {
    root,
    out,
    children: join(out, 'child-coverage'),
    data,
    git,
    tracked: (...paths) =>
      git('ls-files', '--', ...paths)
        .split('\n')
        .filter(Boolean),
    /** A file of the checkout, by its repo-relative path; throws when it cannot be read. */
    readSource: (...path) => readFileSync(join(root, ...path), 'utf8'),
    /** The same, or `undefined` when it cannot be read (lib/collect/conventions.ts). */
    readTracked: (file) => readIfAny(join(root, file)),
  };
}

/**
 * What one run measures and where it writes, from its flags: the `ctx` every stage
 * is handed, and that none of them changes. This repository without `--root` and
 * `--out`; another checkout with both.
 *
 * - `root`: the checkout being measured.
 * - `out`: scratch, every suite's reports and fallow's snapshot. Emptied at the start of a run.
 * - `children`: where every suite's child processes write their NODE_V8_COVERAGE files:
 *   the evidence a script its tests spawn was run, which vitest's coverage cannot see.
 * - `data`: where measurement.json and history.json are read from and written to.
 * - `config`: what the measured repository says about itself (lib/config.ts).
 * - `elsewhere`: another checkout is being measured: its own fallow, its config beside the output.
 * - `discovery`: audit mode, what census:discover said about a checkout this one does not own.
 * - `discovered`: for a checkout whose config was discovered, wholly or in part (lib/detect.ts),
 *   the tracked `.feature` files it was attributed from, the features no rule attributed, and
 *   its discovered JavaScript and TypeScript workspaces.
 * - `discoveryFile`: in audit mode, the discovery.json the run was handed.
 * - `level`: how much of the checkout runs (CONTEXT.md, _level_); 4 outside audit mode.
 * - `stages`: the stages the level runs (lib/stages.ts).
 * - `container`: an audit level that runs the repository, asked for on the host: the run
 *   only starts the audit container, which measures (lib/audit-container.ts).
 * - `inContainer`: the run is census inside that container.
 * - `installFailed`: inside it, why the install left the suites unrun; `null` otherwise.
 * - `here`: this repository's root, which the audit image is built from.
 */
export function target() {
  const root = pathFlag('--root');
  const out = pathFlag('--out');
  const audit = auditFlags(root !== undefined || out !== undefined);
  const whole = {
    discovery: null,
    discovered: null,
    level: 4,
    stages: stagesFor(4, false),
    container: false,
    inContainer: false,
    installFailed: null,
    here: HERE,
  };
  if (root === undefined && out === undefined) {
    const data = join(HERE, 'apps', 'census');
    const own = checkoutAt(HERE, data, join(HERE, '.census'));
    return { ...own, ...whole, elsewhere: false, ...ownConfig(own) };
  }
  if (root === undefined || out === undefined)
    fail(
      '--root <checkout> and --out <dir> go together: one names what is measured, the other where it is written',
    );
  if (!existsSync(root)) fail(`--root ${root} does not exist`);
  const checkout = checkoutAt(root, out, join(out, '.census'));
  return {
    ...checkout,
    ...whole,
    elsewhere: true,
    ...(audit ? enterAudit(audit) : checkoutConfig(checkout)),
  };
}
