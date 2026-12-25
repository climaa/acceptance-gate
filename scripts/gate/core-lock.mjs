// @ts-check
//
// The core is this repository's copy of another one's files, and an edit to it here
// is lost at the next port, or stops that port. This check fails on one.
//
//   node scripts/gate/core-lock.mjs                             the gate's check
//   node scripts/gate/core-lock.mjs --write <parent checkout>   the end of a port
//
// The lock names the parent's commit and a digest of each core file, its package scope
// taken out, written as letters in groups of eight (`hashOf`). The check compares the files as they are on disk with it and reads no
// network, so it says one thing alone: that nothing was edited here. That the parent
// has moved on since is `core-sync.mjs`'s to say, in the parent, and never turns a
// push here red.
//
// `--write` takes the hashes from the parent's `origin/main`, not from the files
// here, and refuses when the two differ: an edit made here cannot bless itself.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  NAMED_BY,
  PARENT_MARK,
  REF,
  ROOTS,
  byRoot,
  coreSources,
  drifted,
  git,
  isCompared,
  scopeOf,
  withoutScope,
} from './core-files.mjs';

export const LOCK_FILE = 'scripts/gate/core-lock.json';

const WRITE = 'node scripts/gate/core-lock.mjs --write <parent checkout>';

/** @typedef {{ parent: string, files: Record<string, string> }} Lock */

/** One letter per hex digit, so a digest holds no digit at all. */
const LETTERS = 'abcdefghijklmnop';

/**
 * A file's digest, written so that nothing reading the lock takes it for something
 * else. A child may scan what it commits for secrets or for the shape of a personal
 * number, and a page of hex digests holds both by chance: a long token after a path
 * that says `token`, a run of eleven digits. So it is letters alone, in groups of
 * eight, which is shorter than any key. 128 bits: enough to tell an edit.
 *
 * @param {string} text
 */
function hashOf(text) {
  const hex = createHash('sha256').update(text).digest('hex').slice(0, 32);
  const letters = [...hex].map((digit) => LETTERS[Number.parseInt(digit, 16)]).join('');

  return /** @type {string[]} */ (letters.match(/.{8}/g)).join(' ');
}

/** @param {import('./core-files.mjs').Sources} sources */
const hashesOf = (sources) =>
  new Map([...sources].map(([file, text]) => [file, hashOf(text)]));

/**
 * The core's files as they are on disk in `repo`: tracked, or new and not ignored.
 *
 * @param {string} repo
 * @returns {import('./core-files.mjs').Sources}
 */
function sourcesOnDisk(repo) {
  const scope = scopeOf(readFileSync(join(repo, NAMED_BY), 'utf8'));
  const listed = git(repo, [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    ...ROOTS,
  ]);
  const files = [...new Set(listed.split('\0'))].filter(
    (file) => file !== '' && isCompared(file) && existsSync(join(repo, file)),
  );
  return new Map(
    files.map((file) => [
      file,
      withoutScope(readFileSync(join(repo, file), 'utf8'), scope),
    ]),
  );
}

/**
 * What `repo` holds that its lock does not say, one line per file.
 *
 * @param {string} repo
 * @returns {string[]}
 */
export function checkLock(repo) {
  const path = join(repo, LOCK_FILE);
  if (!existsSync(path)) return [`${LOCK_FILE} is not there`];

  /** @type {Lock} */
  const lock = JSON.parse(readFileSync(path, 'utf8'));
  const locked = new Map(Object.entries(lock.files));
  const here = hashesOf(sourcesOnDisk(repo));

  return [...new Set([...locked.keys(), ...here.keys()])].sort().flatMap((file) => {
    if (!here.has(file)) return [`missing: ${file}`];
    if (!locked.has(file)) return [`added: ${file}`];
    return here.get(file) === locked.get(file) ? [] : [`edited: ${file}`];
  });
}

/**
 * Writes `repo`'s lock from what `parent` has merged. Throws, writing nothing, when
 * `parent` is not the repository the core comes from or a file here is not its own.
 *
 * @param {string} repo
 * @param {string} parent
 * @returns {Lock}
 */
export function writeLock(repo, parent) {
  const theirs = coreSources(parent);
  if (git(parent, ['ls-tree', '--name-only', REF, '--', PARENT_MARK]) === '') {
    throw new Error(`${parent} is not the repository the core is copied from`);
  }

  const here = sourcesOnDisk(repo);
  const files = drifted(theirs, here);
  if (files.length > 0) {
    throw new Error(
      `these files are not the parent's, so there is nothing to lock yet:\n  ${byRoot(files)}`,
    );
  }

  // The files here and not the parent's list: a child with no manual has no manual kit.
  const hashes = [...hashesOf(here)].sort(([a], [b]) => (a < b ? -1 : 1));
  const lock = {
    parent: git(parent, ['rev-parse', REF]).trim(),
    files: Object.fromEntries(hashes),
  };
  writeFileSync(join(repo, LOCK_FILE), `${JSON.stringify(lock, null, 2)}\n`);
  return lock;
}

/** @param {string} repo @returns {number} The exit code. */
function check(repo) {
  const problems = checkLock(repo);
  if (problems.length === 0) {
    console.log('✓ core lock OK — no core file was edited here.');
    return 0;
  }

  console.error(`✗ core lock: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  console.error(
    `  These files are a copy: change them in the parent, merge there, port them here,\n  then write the lock: ${WRITE}`,
  );
  return 1;
}

/** @param {string} repo @param {string} parent @returns {number} The exit code. */
function write(repo, parent) {
  try {
    const { parent: commit, files } = writeLock(repo, resolve(parent));
    console.log(
      `✓ ${LOCK_FILE} — ${Object.keys(files).length} files at ${commit.slice(0, 8)}`,
    );
    return 0;
  } catch (cause) {
    console.error(`✗ core lock: ${cause instanceof Error ? cause.message : cause}`);
    return 1;
  }
}

/** @param {string[]} args @returns {number} The exit code. */
function main(args) {
  const [flag, parent] = args;
  if (flag === undefined) return check(process.cwd());
  if (flag === '--write' && parent !== undefined) return write(process.cwd(), parent);

  console.error(`usage: node scripts/gate/core-lock.mjs\n       ${WRITE}`);
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
