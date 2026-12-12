// @ts-check
//
// `pnpm manual:stills [--product <slug>] [--tour <slug>] [--out <dir>] [--port <n>]`
//
// Builds the console, then runs the `docs` lane (apps/e2e/playwright.docs.config.ts),
// which serves the `sample` world, photographs each tour step with a `path` in
// light and dark, and writes `public/stills/<product>/<tour>/<n>-<theme>.webp`
// and `content/stills/<product>.json` under the manual app — or under `--out`,
// for a run whose stills are looked at and thrown away. It refuses to write
// either when §5.3's validator fails, and names the still.
//
// A person runs it, reviews the stills, and commits them in their own PR. It is
// in no gate list.
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  StillsArgsError,
  laneCommands,
  laneEnv,
  outRootOf,
  parseStillsArgs,
} from './stills-cli.mjs';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(app, '..', '..');

function main() {
  const args = parseStillsArgs(process.argv.slice(2));
  const outRoot = outRootOf(args, app, resolve);
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  const env = { ...process.env, ...laneEnv(args, outRoot, commit) };

  for (const command of laneCommands()) {
    const run = spawnSync('pnpm', command, { cwd: root, env, stdio: 'inherit' });

    if (run.status !== 0) process.exit(run.status ?? 1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    if (!(error instanceof StillsArgsError)) throw error;
    console.error(error.message);
    process.exit(2);
  }
}
