#!/usr/bin/env node
// `pnpm census:discover --root <checkout> --out <dir>`: read what a repository
// this one does not own is, from its files alone, and write `<dir>/discovery.json`
// (CONTEXT.md, _Auditing_).
//
// Nothing of the checkout runs: no install, no script, no binary. The one
// command spawned is `git` (`ls-files`, `rev-parse HEAD`, `remote get-url
// origin`), with the checkout's fsmonitor hook turned off, and every file is read
// as text. Nothing is written inside `--root`, and an `--out` inside it is
// refused. Everything it decides lives in `lib/discover.ts`; this file only reads
// and writes. Its work is behind `main()`, so importing it runs nothing.
//
// A repository with no JavaScript, TypeScript or Python is out of scope: it prints
// why and exits 2, writing nothing. A discovery the schema refuses exits 1,
// writing nothing.
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { discover, discoverySchema, githubRepo } from '../lib/discover.ts';

const BIG = 256 * 1024 * 1024;

const log = (line) => process.stderr.write(`census: ${line}\n`);

function fail(message, code = 1) {
  log(message);
  process.exit(code);
}

/** The value after a required flag, as an absolute path. */
function pathFlag(name) {
  const at = process.argv.indexOf(name);
  const value = at === -1 ? undefined : process.argv[at + 1];
  if (!value || value.startsWith('--'))
    fail(`${name} <dir> is required: census:discover --root <checkout> --out <dir>`);
  return resolve(value);
}

/** A path with symlinks resolved as far as it exists, so a link cannot hide `--out` inside `--root`. */
function real(path) {
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  return parent === path ? path : join(real(parent), basename(path));
}

function refuseOutInsideRoot(root, out) {
  const rel = relative(real(root), real(out));
  const inside = rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  if (inside)
    fail(
      `--out ${out} is inside --root ${root}: discovery never writes into the checkout`,
    );
}

/** Run git in the checkout; its trimmed stdout, or `null` when it fails. */
function git(root, ...args) {
  try {
    return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: BIG,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

/** A tracked file's text, or `null` when it is absent or not a file. */
const reader = (root) => (file) => {
  try {
    return readFileSync(join(root, file), 'utf8');
  } catch {
    return null;
  }
};

export function main() {
  const root = pathFlag('--root');
  const out = pathFlag('--out');
  refuseOutInsideRoot(root, out);
  const listed = git(root, 'ls-files', '-z');
  const commit = git(root, 'rev-parse', 'HEAD');
  if (listed === null || commit === null)
    fail(`--root ${root} is not a git checkout with a commit`);
  const found = discover(
    { files: listed.split('\0').filter(Boolean), read: reader(root) },
    { repo: githubRepo(git(root, 'remote', 'get-url', 'origin')), commit },
  );
  if ('outOfScope' in found) fail(`out of scope: ${found.outOfScope}`, 2);
  const parsed = discoverySchema.safeParse(found);
  if (!parsed.success)
    fail(
      `nothing was written; the discovery fails its schema:\n  ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ')}`,
    );
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'discovery.json'), `${JSON.stringify(parsed.data, null, 2)}\n`);
  log(
    `wrote ${join(out, 'discovery.json')}: ${found.workspaces.length} workspace(s), ${found.missing.length} missing`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main();
