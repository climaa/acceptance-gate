// The route visits stage of census:measure: run the repository's acceptance suite and
// read which pages each scenario opened, as `@gate/e2e-kit` leaves them beside the
// run's results. Which route of which app each one is, is decided in
// lib/collect/route-visits.ts.
//
// It runs under CI=1, so Playwright starts every server itself: a server someone left
// on one of the ports would answer for other code. A port that is taken then fails the
// run. A run that fails says nothing of the routes it did not reach, so it opens no
// gap: every app's visits are unmeasured, with the reason, and the measurement goes on.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { routeVisits, scenarioVisitsSchema } from '../lib/collect/route-visits.ts';

/** `VISITS_FOLDER` of `packages/e2e-kit/src/route-visits.ts`. */
const FOLDER = 'route-visits';
/** Above the suite's own `globalTimeout` and the builds before it. */
const LIMIT = 25 * 60_000;
const BIG = 256 * 1024 * 1024;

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

/** The run's visits, or why there are none to go by. */
function runSuite({ root, visits: { task, results }, log, run }) {
  const folder = join(root, results, FOLDER);
  // What an earlier run left is never read as this one's.
  rmSync(folder, { recursive: true, force: true });
  log(`turbo ${task}, for the routes its scenarios open`);
  const ended = run('pnpm', ['exec', 'turbo', 'run', task, '--output-logs=errors-only'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: BIG,
    timeout: LIMIT,
    env: { ...process.env, CI: '1' },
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
  const { scenarios, reason } = runSuite({ root, visits: config.visits, log, run });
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
