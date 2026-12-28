// The layout shift stage of census:measure: per app with a serve entry, what is
// published, what of this checkout is not, and how much the pages of each side
// shift. The reading is scripts/layout-shift.mjs's, spawned and waited for, so that
// `main()` stays synchronous; the rules are in lib/layout-shift.ts,
// lib/collect/layout-shift.ts and lib/collect/unreleased.ts.
//
// Production is read when the app has an address and the last reading no longer stands
// (layout-shift/reuse.mjs): every request to it counts against its host's allowance. The local build is read too
// when the app has code production lacks, or may have. An app that fails, or a side
// of it, is unmeasured with its reason and the run goes on.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  INSTALL_BROWSER,
  NO_BROWSER,
  rewritesIn,
  withKnownRoutes,
  withLocalOnly,
  withoutGone,
} from '../lib/collect/layout-shift.ts';
import { routerFiles, withoutMissPages } from '../lib/collect/router-files.ts';
import { pagesRouteStates, routeStates } from '../lib/collect/routes.ts';
import { unreleasedOf } from '../lib/collect/unreleased.ts';
import {
  finishedNotes,
  layoutShiftOf,
  listedOn,
  unconfirmedIn,
} from '../lib/layout-shift.ts';
import { shiftSideSchema } from '../lib/measurement.ts';
import { readingKey, readNow, standingReading } from './layout-shift/reuse.mjs';

const MEASURER = fileURLToPath(new URL('./layout-shift.mjs', import.meta.url));
/** Longer than the measurer gives an app, so it ends by itself unless it is stuck. */
const LIMIT = 15 * 60_000;
/** For git and pnpm: a fetch with no network, or one asking for a password, never ends. */
const COMMAND_LIMIT = 60_000;
const BIG = 256 * 1024 * 1024;
/** What the measurer needs of the shell. What it starts gets less (its own `childEnv`). */
const ENV = ['PATH', 'HOME', 'TMPDIR', 'PLAYWRIGHT_BROWSERS_PATH'];

const unmeasured = (reason) => ({ state: 'unmeasured', reason });

/** Everything a step needs from outside: the checkout, the log, and how a command runs. */
function tools({ root, log, run }) {
  const spawn = (command, args, options = {}) =>
    run(command, args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: BIG,
      timeout: COMMAND_LIMIT,
      ...options,
    });

  const tryGit = (...args) => spawn('git', args);
  /** What git printed; it throws when git refused. */
  function git(...args) {
    const result = tryGit(...args);
    if (result.error || result.status !== 0)
      throw new Error(`git ${args[0]} failed: ${(result.stderr ?? '').trim()}`);
    return result.stdout;
  }

  /**
   * The measurer, waited for: what it printed, or why it did not end by itself. A
   * child stopped at the limit may still report status 0, so the error goes first.
   * SIGKILL, because spawnSync waits for a child that handles any other signal.
   */
  function measurer(args) {
    const result = spawn(process.execPath, [MEASURER, ...args], {
      env: Object.fromEntries(
        ENV.flatMap((n) => (process.env[n] === undefined ? [] : [[n, process.env[n]]])),
      ),
      stdio: ['ignore', 'pipe', 'inherit'],
      timeout: LIMIT,
      killSignal: 'SIGKILL',
    });
    if (result.error?.code === 'ETIMEDOUT') return { problem: 'timed out' };
    if (result.error) return { problem: `did not run: ${result.error.message}` };
    if (result.status === null) return { problem: `stopped by ${result.signal}` };
    return { status: result.status, stdout: result.stdout };
  }

  return { root, log, spawn, tryGit, git, measurer, fetched: new Set() };
}

const lines = (text, by = '\0') => text.split(by).filter(Boolean);

/**
 * Removes the Storybook build of the checkout. With one on disk the console's first
 * page lists it, which production's cannot. Only that directory, and only when git
 * ignores it: Turbo has it, and puts it back when the next stage asks.
 */
function removeStorybookBuild({ root, log, tryGit }, storybook) {
  const build = join(storybook, 'storybook-static');
  if (!existsSync(join(root, build))) return;
  if (tryGit('check-ignore', '--quiet', '--', build).status === 0)
    rmSync(join(root, build), { recursive: true, force: true });
  else log(`layout shift: ${build} stays, since git does not ignore it`);
}

/** What production's first page says about its build, or the reason it was not read. */
function readPublished({ measurer }, url) {
  const result = measurer(['--tags', url]);
  if (result.problem) return { reason: `the version was not read: ${result.problem}` };
  try {
    return JSON.parse(result.stdout);
  } catch {
    return { reason: 'the version was not read: the answer is not JSON' };
  }
}

/**
 * Whether git has a ref. The tag of a version is fetched when it is missing, once
 * for all the apps, and no other.
 */
function resolves({ tryGit, log, fetched }, ref) {
  const has = () => tryGit('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
  if (has().status === 0) return true;
  if (!ref.startsWith('refs/tags/') || fetched.has(ref)) return false;
  fetched.add(ref);
  log(`layout shift: fetching ${ref}`);
  tryGit('fetch', '--no-tags', 'origin', `${ref}:${ref}`);
  return has().status === 0;
}

/**
 * The workspaces the app's production dependencies reach, by path. Asked for by
 * the package's name: by its path pnpm lists the app alone, with no error. Plain
 * `--filter` would follow devDependencies too.
 */
function dependenciesOf({ root, spawn }, app) {
  const { name } = JSON.parse(readFileSync(join(root, app, 'package.json'), 'utf8'));
  const args = ['--filter-prod', `${name}...`, 'ls', '--depth', '-1', '--json'];
  const result = spawn('pnpm', args);
  const listed = !result.error && result.status === 0 ? JSON.parse(result.stdout) : [];
  const from = realpathSync(root);
  const paths = listed.map(({ path }) => relative(from, realpathSync(path)) || '.');
  if (!paths.includes(app)) throw new Error(`pnpm did not list what ${app} depends on`);
  return paths.filter((path) => path !== app);
}

/**
 * What is published, what is not released, and the published commit when it is
 * known. Undefined for an app with no address.
 */
function releaseOf(kit, app, { url, reads }) {
  if (url === undefined) return undefined;
  const published = readPublished(kit, url);
  if (published.reason)
    return { unreleased: { state: 'unknown', reason: published.reason } };
  const history = {
    resolves: (ref) => resolves(kit, ref),
    changedSince: (ref) =>
      lines(kit.git('diff', '--name-only', '--no-renames', '-z', `${ref}..HEAD`)),
  };
  try {
    const builtFrom = { app, dependencies: dependenciesOf(kit, app), reads };
    return { published, ...unreleasedOf(published, history, builtFrom) };
  } catch (cause) {
    return { published, unreleased: { state: 'unknown', reason: cause.message } };
  }
}

/** The app's routes in the tree of a commit, without the pages that only miss. */
function routesAt({ git }, commit, app) {
  const files = lines(git('ls-tree', '-r', '-z', '--name-only', commit, '--', app));
  const pages = (router) => {
    const { at, files: own } = routerFiles(files, app, router);
    return withoutMissPages(own, (file) => git('show', `${commit}:${at}/${file}`));
  };
  const states = [...routeStates(pages('app')), ...pagesRouteStates(pages('pages'))];
  return [...new Set(states.map(({ route }) => route))];
}

/** The side a finished run wrote, or why there is none. */
function sideWritten({ status }, file) {
  if (!existsSync(file)) return unmeasured(`the measurer exited ${status}, with no side`);
  let written;
  try {
    written = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return unmeasured('the measurer wrote no JSON');
  }
  const side = shiftSideSchema.safeParse(written);
  return side.success ? side.data : unmeasured('the measurer wrote no side');
}

/** Stops the server a measurer left behind: one that was killed cleans nothing. */
function stopLeftBehind({ log, kill }, file) {
  if (!existsSync(file)) return;
  const pgid = Number(readFileSync(file, 'utf8'));
  rmSync(file, { force: true });
  // 0 and 1 would name this process's own group, and every process.
  if (!Number.isInteger(pgid) || pgid <= 1) return;
  try {
    kill(-pgid, 'SIGKILL');
    log(`layout shift: process group ${pgid} was left running, and is stopped`);
  } catch {
    // Gone already.
  }
}

/** One side of one app, read by the measurer. */
function readSide(kit, { app, source, input, dir }) {
  const name = join(dir, `${app.replaceAll('/', '_')}.${source}`);
  const [file, out] = [`${name}.in.json`, `${name}.out.json`];
  writeFileSync(file, JSON.stringify(input));
  const where = source === 'local' ? ['--root', kit.root] : [];
  const command = ['--app', app, '--source', source, ...where];
  const started = kit.now();
  const result = kit.measurer([...command, '--in', file, '--out', out, '--checked']);
  stopLeftBehind(kit, `${out}.pgid`);
  for (const line of lines(result.stdout ?? '', '\n')) kit.log(`  ${line}`);
  const side = result.problem ? unmeasured(result.problem) : sideWritten(result, out);
  const seconds = Math.round((kit.now() - started) / 1000);
  kit.log(`layout shift: ${app}, ${source}: ${side.reason ?? 'measured'}, ${seconds} s`);
  return side;
}

/** Why no page can be believed, from the control pages; undefined when they read right. */
function controlFailure({ measurer, log }) {
  const result = measurer(['--self-check']);
  if (result.problem) return `the control failed: ${result.problem}`;
  if (result.status === 0) return undefined;
  const said = lines(result.stdout, '\n');
  for (const line of said) log(`  ${line}`);
  const [, problem = `exit code ${result.status}`] =
    said.map((line) => /^The control failed: (.*)$/.exec(line)).find(Boolean) ?? [];
  const noBrowser = problem === NO_BROWSER || problem.startsWith('the browser ');
  return noBrowser ? problem : `the control failed: ${problem}`;
}

/** Every address a side was asked for. */
const askedOn = (side) =>
  side?.state === 'measured' ? listedOn(side).map(({ read }) => read.url) : [];

/** Production, from the last reading while it stands, and when and with what it was read. */
function readProduction(kit, app, { entry, release, previous, routes }, read) {
  const { url, paths } = entry;
  const key = readingKey({ url, paths, routes });
  const { published } = release;
  const standing = standingReading({ previous, published, key, now: kit.now() });
  if (standing) {
    kit.log(
      `layout shift: ${app}, production: not asked again, read ${standing.read.at} at the same commit`,
    );
    return { production: standing.result, read: standing.read };
  }
  const production = read('production', {});
  return {
    production,
    ...(production.state === 'measured' && { read: readNow(key, kit.now()) }),
  };
}

/** Both sides as the measurer read them; local only when it has something to add. */
function readSides(kit, app, { entry, release, previous, routes, control, dir }) {
  const read = (source, known) =>
    control
      ? unmeasured(control)
      : readSide(kit, { app, source, dir, input: { serve: entry, routes, ...known } });
  const published =
    release && readProduction(kit, app, { entry, release, previous, routes }, read);
  const production = published?.production;
  if (release?.unreleased.state === 'none') return published;
  const local =
    entry.local === false
      ? unmeasured('its serve entry says it is not built here')
      : read('local', {
          asked: askedOn(production),
          rewrites: rewritesIn(
            [previous?.local, previous?.production?.result, production],
            routes.local,
          ),
        });
  return { ...published, local };
}

/** The sides made to agree: each address on both, under its route, and none that is on neither. */
function reconciled(kit, app, sides, { entry, routes, previous }) {
  const every = [...new Set([...routes.local, ...(routes.production ?? [])])];
  const before = [previous?.production?.result, previous?.local];
  const filed = (side) => side && withKnownRoutes(side, before, every);
  const local = filed(sides.local);
  const production =
    sides.production &&
    withLocalOnly(filed(sides.production), local, {
      routes: routes.production,
      paths: entry.paths,
    });
  const { sides: kept, gone } = withoutGone({ production, local });
  for (const url of gone)
    kit.log(`layout shift: ${app}: ${url} is on no side any more, and is left out`);
  return kept;
}

/** An app's record from its sides, with what is still not confirmed. */
function recordOf(kit, app, { production, read, local }, { entry, release, previous }) {
  const now = {
    ...(production && {
      production: {
        url: entry.url,
        ...release.published,
        unreleased: release.unreleased,
        ...(read && { read }),
        result: production,
      },
    }),
    ...(local && { local }),
    ...(entry.worked && { worked: entry.worked }),
  };
  const shift = { ...now, unconfirmed: unconfirmedIn(previous, now) };
  for (const { url } of shift.unconfirmed)
    kit.log(`layout shift: ${app}: ${url} was over the line, and is not confirmed`);
  for (const route of finishedNotes(shift))
    kit.log(`layout shift: ${app}: ${route} reads good now: its "worked" note can go`);
  return shift;
}

/** One app, whatever goes wrong with it. */
function measureApp(kit, app, { entry, release, previous, control, dir }) {
  const facts = { entry, release, previous };
  try {
    const routes = {
      local: routesAt(kit, 'HEAD', app),
      ...(release?.deployed && { production: routesAt(kit, release.deployed, app) }),
    };
    const sides = readSides(kit, app, { ...facts, routes, control, dir });
    const agreed = reconciled(kit, app, sides, { entry, routes, previous });
    return recordOf(kit, app, { ...agreed, read: sides.read }, facts);
  } catch (cause) {
    kit.log(`layout shift: ${app}: ${cause.message}`);
    const failed = unmeasured(cause.message);
    const alone = release?.unreleased.state === 'none';
    const sides = { production: release && failed, local: alone ? undefined : failed };
    return recordOf(kit, app, sides, facts);
  }
}

/** The apps the previous measurement read, by path. */
const readBefore = (before) =>
  new Map(
    (before?.workspaces ?? []).flatMap((ws) => {
      const shift = layoutShiftOf(ws);
      return shift ? [[ws.path, shift]] : [];
    }),
  );

/**
 * Every app with a serve entry, read.
 * @param {object} options
 * @param {string} options.root the checkout
 * @param {string} options.out the run's scratch directory
 * @param {{ storybook: string | null, serve?: Record<string, object> }} options.config
 * @param {object} [options.before] the previous measurement
 * @param {(line: string) => void} options.log
 * @param {typeof spawnSync} [options.run] how a command runs; a test passes a stand-in
 * @param {(pid: number, signal: string) => unknown} [options.kill]
 * @param {() => number} [options.now]
 * @returns {{ shifts: Map<string, import('../lib/measurement.ts').LayoutShift>, lastLine?: string }}
 *   the record per workspace path, and what the run has to end by saying
 */
export function layoutShiftStage({
  root,
  out,
  config: { storybook, serve = {} },
  before,
  log,
  run = spawnSync,
  kill = (pid, signal) => process.kill(pid, signal),
  now = Date.now,
}) {
  const shifts = new Map();
  if (storybook === null) {
    log(
      'layout shift: skipped, the repository has no Storybook, so its Visual is not measured and has no place for it',
    );
    return { shifts };
  }
  const previous = readBefore(before);
  for (const app of previous.keys())
    if (!serve[app])
      log(`layout shift: ${app} is no longer measured: it has no serve entry`);
  const apps = Object.entries(serve);
  if (apps.length === 0) return { shifts };

  const kit = { ...tools({ root, log, run }), kill, now };
  const dir = join(out, 'layout-shift');
  mkdirSync(dir, { recursive: true });
  removeStorybookBuild(kit, storybook);
  const releases = new Map(apps.map(([app, entry]) => [app, releaseOf(kit, app, entry)]));
  for (const [app, release] of releases)
    if (release)
      log(
        `layout shift: ${app}: unreleased code: ${release.unreleased.reason ?? release.unreleased.state}`,
      );
  log('layout shift: the control pages');
  const control = controlFailure(kit);
  if (control) log(`layout shift: nothing is measured: ${control}`);
  for (const [app, entry] of apps) {
    const facts = { entry, release: releases.get(app), previous: previous.get(app) };
    shifts.set(app, measureApp(kit, app, { ...facts, control, dir }));
  }
  return control === NO_BROWSER
    ? { shifts, lastLine: `layout shift: ${NO_BROWSER}. Install it: ${INSTALL_BROWSER}` }
    : { shifts };
}
