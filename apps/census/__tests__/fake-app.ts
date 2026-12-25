// A Next app with no Next in it, for the local side's tests: a build script and a
// `next` binary that do what the test's env tells them, as real processes in
// real process groups. No browser and no network beyond the loopback.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * FAKE_BUILD: `ok`, `fail` (prints, exits 1) or `hang`.
 * FAKE_NEXT: `serve`, `silent` (takes connections, never answers), `stubborn`
 * (serves, and it and its child ignore SIGTERM), `exit` (exits 3), `deaf` (never
 * listens). Each server writes its pid and its child's to PIDS_FILE, and the Host of
 * every request to HOSTS_FILE.
 */
const BUILD = `
const mode = process.env.FAKE_BUILD ?? 'ok';
if (mode === 'fail') { console.log('Type error: nothing here'); process.exit(1); }
if (mode === 'hang') setInterval(() => {}, 1000);
`;

const NEXT = `#!/usr/bin/env node
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const mode = process.env.FAKE_NEXT ?? 'serve';
const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];
if (mode === 'exit') process.exit(3);
const deaf = mode === 'stubborn' ? "process.on('SIGTERM', () => {});" : '';
const child = spawn(process.execPath, ['-e', deaf + 'setInterval(() => {}, 1000);'], {
  stdio: 'ignore',
});
if (mode === 'stubborn') process.on('SIGTERM', () => {});
fs.writeFileSync(process.env.PIDS_FILE, JSON.stringify([process.pid, child.pid]));
if (mode === 'deaf') setInterval(() => {}, 1000);
else
  http
    .createServer((req, res) => {
      fs.appendFileSync(process.env.HOSTS_FILE, req.headers.host + '\\n');
      if (mode === 'silent') return;
      if (req.url.startsWith('/sitemap.xml')) res.end(process.env.SITEMAP ?? '');
      else res.end('<p>page</p>');
    })
    .listen(Number(option('--port')), option('--hostname'));
`;

export interface FakeApp {
  root: string;
  app: string;
  /** The env the app is served with: the files it writes, and `modes`. */
  env: (modes?: Record<string, string>) => Record<string, string>;
  /** The pids the last server wrote: its own and its child's. */
  pids: () => number[];
  /** The Host of every request the server took. */
  hosts: () => string[];
}

/** A checkout with one app at `apps/web`, under git. */
export function fakeApp(): FakeApp {
  const root = mkdtempSync(path.join(tmpdir(), 'layout-shift-local-'));
  const app = 'apps/web';
  const cwd = path.join(root, app);
  mkdirSync(path.join(cwd, 'node_modules', '.bin'), { recursive: true });
  writeFileSync(
    path.join(cwd, 'package.json'),
    JSON.stringify({ name: 'web', private: true, scripts: { build: 'node build.js' } }),
  );
  writeFileSync(path.join(cwd, 'build.js'), BUILD);
  const next = path.join(cwd, 'node_modules', '.bin', 'next');
  writeFileSync(next, NEXT);
  chmodSync(next, 0o755);
  execFileSync('git', ['init', '-q', root]);
  const files = {
    PIDS_FILE: path.join(root, 'pids'),
    HOSTS_FILE: path.join(root, 'hosts'),
  };
  writeFileSync(files.PIDS_FILE, '[]');
  writeFileSync(files.HOSTS_FILE, '');
  return {
    root,
    app,
    env: (modes = {}) => ({ ...files, ...modes }),
    pids: () => JSON.parse(readFileSync(files.PIDS_FILE, 'utf8')) as number[],
    hosts: () => readFileSync(files.HOSTS_FILE, 'utf8').split('\n').filter(Boolean),
  };
}

/** Whether a process is alive. */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
