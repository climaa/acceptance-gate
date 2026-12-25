// A local side's server: the app's own build, then `next start` on a free port of
// the loopback, each in a process group of its own so that one signal reaches all
// it started. The child gets PATH, HOME and the stated env, nothing else of the
// shell: a token there would make the page the measurer reads differ from the
// one a reader gets.
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { join } from 'node:path';

import { LOOPBACK_HOST } from '@gate/visual-diff/static-server';

import { sleep } from './release.mjs';

/** How often a starting server and a stopping group are looked at. */
const POLL = 100;
/** Lines of a failed build's output kept for the log. */
const TAIL = 20;

/** A port nobody listens on now. */
export function freePort() {
  return new Promise((done, failed) => {
    const server = createServer();
    server.once('error', failed);
    server.listen(0, LOOPBACK_HOST, () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/**
 * What the child is given: PATH, HOME and the stated env.
 * @param {Record<string, string>} [env]
 * @param {Record<string, string | undefined>} [from]
 */
export function childEnv(env = {}, from = process.env) {
  const own = Object.fromEntries(
    ['PATH', 'HOME'].filter((name) => from[name] !== undefined).map((n) => [n, from[n]]),
  );
  return { ...own, ...env };
}

/**
 * The `.env` files in the app's directory that git does not track, which Next
 * would load. Only their names are read.
 */
export function untrackedEnv(root, app) {
  const names = readdirSync(join(root, app)).filter((name) => name.startsWith('.env'));
  if (names.length === 0) return [];
  const tracked = execFileSync(
    'git',
    ['-C', root, 'ls-files', '-z', '--', ...names.map((name) => join(app, name))],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);
  return names.filter((name) => !tracked.includes(join(app, name)));
}

/** Whether any process of the group is alive. */
export function groupAlive(pgid) {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (cause) {
    // EPERM: alive, but not ours to signal.
    return cause.code === 'EPERM';
  }
}

const signalGroup = (pgid, signal) => {
  try {
    process.kill(-pgid, signal);
  } catch {
    // Gone already.
  }
};

/** Waits until the group is gone, or `ms` have passed. Whether it is gone. */
async function gone(pgid, ms) {
  const until = Date.now() + ms;
  while (groupAlive(pgid)) {
    if (Date.now() >= until) return false;
    await sleep(POLL);
  }
  return true;
}

/**
 * SIGTERM to the group, then SIGKILL once `budget` is spent. It always ends, and
 * the group is gone when it does.
 */
export async function stopGroup(pgid, budget) {
  signalGroup(pgid, 'SIGTERM');
  if (await gone(pgid, budget)) return 'stopped';
  signalGroup(pgid, 'SIGKILL');
  await gone(pgid, Infinity);
  return 'killed';
}

/**
 * Starts `command` in a group of its own. `onGroup` hears its id at once, so a
 * caller stopped a moment later still knows what to stop. The output's last
 * lines are kept, for a failure's log.
 */
export function startGroup(command, args, { cwd, env, onGroup }) {
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tail = [];
  const keep = (chunk) => {
    tail.push(...String(chunk).split('\n').filter(Boolean));
    tail.splice(0, Math.max(0, tail.length - TAIL));
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const ended = new Promise((done) => {
    child.once('error', (cause) => done({ code: null, error: cause.message }));
    child.once('exit', (code, signal) => done({ code, signal }));
  });
  if (child.pid !== undefined) onGroup(child.pid);
  return { pgid: child.pid, ended, tail };
}

const exitOf = ({ code, signal, error }) =>
  error ?? (signal ? `stopped by ${signal}` : `exit code ${code}`);

/**
 * The app's own build script, within `limit`. Undefined when it built; else why
 * not. A build past its limit has its group stopped.
 */
export async function build({ cwd, env, limit, budget, onGroup, log }) {
  const run = startGroup('pnpm', ['run', 'build'], { cwd, env, onGroup });
  let timer;
  const late = new Promise((done) => (timer = setTimeout(done, limit, 'timed out')));
  const outcome = await Promise.race([run.ended, late]);
  clearTimeout(timer);
  // What the build left behind, or the build itself past its limit.
  if (run.pgid !== undefined && groupAlive(run.pgid)) await stopGroup(run.pgid, budget);
  if (outcome === 'timed out') return 'the build timed out';
  if (outcome.code === 0) return undefined;
  for (const line of run.tail) log(`  ${line}`);
  return `the build failed: ${exitOf(outcome)}`;
}

/** Whether something takes connections on the port now. */
const listening = (port) =>
  new Promise((done) => {
    const socket = connect({ host: LOOPBACK_HOST, port });
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
  });

/**
 * `next start` on `port` of the loopback. Its group's id, or why it did not take
 * connections within `limit`.
 */
export async function start({ cwd, env, port, limit, onGroup, log }) {
  const run = startGroup(
    join(cwd, 'node_modules', '.bin', 'next'),
    ['start', '--hostname', LOOPBACK_HOST, '--port', String(port)],
    { cwd, env, onGroup },
  );
  let exited;
  run.ended.then((outcome) => (exited = outcome));
  const until = Date.now() + limit;
  for (;;) {
    if (exited !== undefined) {
      for (const line of run.tail) log(`  ${line}`);
      return { problem: `the server stopped: ${exitOf(exited)}` };
    }
    if (await listening(port)) return { pgid: run.pgid };
    if (Date.now() >= until)
      return { pgid: run.pgid, problem: 'the server did not start: timed out' };
    await sleep(POLL);
  }
}
