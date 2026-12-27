// The route visits stage of census:measure: run the repository's acceptance suite and
// read which pages each scenario opened, as `@gate/e2e-kit` leaves them beside the
// run's results. Which route of which app each one is, is decided in
// lib/collect/route-visits.ts.
//
// It runs under CI=1, so Playwright starts every server itself: a server someone left
// on one of the ports would answer for other code. A port that is taken then fails the
// run. A run that fails says nothing of the routes it did not reach, so it opens no
// gap: every app's visits are unmeasured, with the reason, and the measurement goes on.
//
// It runs as the repository's own gate runs it, with the gate's `CHECK_ENV`: an app
// built without it may ask for a store the suite never starts. And over no page a
// server of an earlier build kept: `next build` clears them, but Turbo restores a build
// it has over what is there, so the old pages would be served as the new build's.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { routeVisits, scenarioVisitsSchema } from '../lib/collect/route-visits.ts';

/** `VISITS_FOLDER` of `packages/e2e-kit/src/route-visits.ts`. */
const FOLDER = 'route-visits';
/** Above the suite's own `globalTimeout` and the builds before it. */
const LIMIT = 25 * 60_000;
const BIG = 256 * 1024 * 1024;
/** Where a repository of the family says what its gate's checks run with. */
const GATE = 'scripts/gate/project.mjs';
/** For reading it: a module of constants. */
const READ_LIMIT = 30_000;
/** Where `next start` keeps the pages it renders, in a build's directory. */
const KEPT_PAGES = 'server/route-cache';

/** Every scenario's visits in the folder; none for one the run did not write. */
function readVisits(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) =>
      scenarioVisitsSchema.parse(JSON.parse(readFileSync(join(folder, name), 'utf8'))),
    );
}

/** What was read of one app, in a line of the log. */
const summaryOf = (app) =>
  app.state === 'measured'
    ? `${app.visited.length} of ${app.visited.length + app.unvisited.length} routes visited`
    : app.reason;

/**
 * The variables the repository's gate runs its checks with (`CHECK_ENV`): none for a
 * repository with no such file, and `undefined` when the file does not say. Read in a
 * process of its own, since the module is the checkout's and `main()` is synchronous.
 */
function gateEnv(root, run) {
  const file = join(root, GATE);
  if (!existsSync(file)) return {};
  const read = `const { CHECK_ENV = {} } = await import(${JSON.stringify(pathToFileURL(file).href)}); process.stdout.write(JSON.stringify(CHECK_ENV));`;
  const { status, stdout } = run(
    process.execPath,
    ['--input-type=module', '--eval', read],
    { cwd: root, encoding: 'utf8', timeout: READ_LIMIT },
  );
  if (status !== 0) return undefined;
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
  }
}

/** Removes the pages an earlier server kept, in every build of the apps (`.next`,
 *  `.next-e2e`). The builds stay. */
function forgetKeptPages(root, apps) {
  for (const app of apps) {
    const dir = join(root, app);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter((entry) => entry.startsWith('.next')))
      rmSync(join(dir, name, KEPT_PAGES), { recursive: true, force: true });
  }
}

/** The run's visits, or why there are none to go by. */
function runSuite({ root, visits: { task, results }, apps, log, run }) {
  const folder = join(root, results, FOLDER);
  // What an earlier run left is never read as this one's.
  rmSync(folder, { recursive: true, force: true });
  const env = gateEnv(root, run);
  if (env === undefined) {
    log(`${task} was not run: ${GATE} could not be read`);
    return { reason: `${GATE} could not be read` };
  }
  forgetKeptPages(root, apps);
  log(`turbo ${task}, for the routes its scenarios open`);
  const ended = run('pnpm', ['exec', 'turbo', 'run', task, '--output-logs=errors-only'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: BIG,
    timeout: LIMIT,
    env: { ...env, ...process.env, CI: '1' },
  });
  if (ended.status !== 0) {
    log(`${task} failed\n${(ended.stderr || ended.stdout || '').slice(-4000)}`);
    return { reason: `${task} did not pass` };
  }
  const scenarios = readVisits(folder);
  return scenarios.length === 0 ? { reason: `${task} recorded no visit` } : { scenarios };
}

/**
 * Per workspace path, which routes the suite opens. Empty when the config names no
 * suite to run (`visits`), which measures nothing and opens no gap.
 * @param {{ root: string, config: import('../lib/config.ts').CensusConfig,
 *   routes: Record<string, string[]>, log: (line: string) => void,
 *   run?: typeof spawnSync }} stage
 */
export function routeVisitsStage({ root, config, routes, log, run = spawnSync }) {
  if (config.visits === undefined) return {};
  const { scenarios, reason } = runSuite({
    root,
    visits: config.visits,
    apps: Object.values(config.apps),
    log,
    run,
  });
  if (scenarios === undefined) {
    const unmeasured = { state: 'unmeasured', reason };
    return Object.fromEntries(
      Object.keys(routes)
        .filter((path) => routes[path].length > 0)
        .map((path) => [path, unmeasured]),
    );
  }
  const read = routeVisits(scenarios, routes, config);
  for (const [path, app] of Object.entries(read)) log(`${path}: ${summaryOf(app)}`);
  return read;
}
