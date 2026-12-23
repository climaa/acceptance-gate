// @ts-check
//
// Every child project keeps a copy of the core packages (CONTEXT.md, _core
// package_), and a copy is meant to be this repository's file for file but for the
// package scope. Nothing else says so when a fix reaches one copy and not the
// rest, which is how four versions of `bugsink.ts` came to exist.
//
//   node scripts/core-sync.mjs           each child checked out beside this one
//   node scripts/core-sync.mjs <dir>     each child checked out under <dir>
//
// It compares `origin/main` of each, fetched first, never a working tree. Run it
// by hand after a port and at a release. It is not in the gate: the children are
// private and CI cannot read them. A child it could not read is "not checked",
// never "in sync".
//
// Exit 0: every child in sync. 1: at least one drifted. 2: none drifted, but at
// least one was not checked.
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REF = 'origin/main';

/** The packages compared: `CORE_PACKAGES` of apps/census, which a test holds this to. */
export const PACKAGES = [
  'packages/logger',
  'packages/manual-kit',
  'packages/tsconfig',
  'packages/ui',
  'packages/visual-diff',
];

/** Copied only by a child that has a manual, so a child without one is not behind. */
const OPTIONAL = 'packages/manual-kit/';

/**
 * What each repository states for itself inside a core package: its versions, its
 * coverage floor, its baselines, and what the differ asks of it.
 *
 * @param {string} file
 */
const isOwn = (file) =>
  file.endsWith('/package.json') ||
  file.startsWith('packages/visual-diff/__baselines__/') ||
  [
    'packages/logger/vitest.config.ts',
    'packages/manual-kit/vitest.config.ts',
    'packages/visual-diff/src/project.mjs',
    'packages/visual-diff/src/__tests__/project.test.mjs',
  ].includes(file);

/** PROJECT_INDEX.md, _Child projects_. */
export const CHILDREN = [
  'mape-tournament',
  'portafolio',
  'trucutru',
  'jardinero-gerad',
  'torn',
  'pension-imss',
];

/** @typedef {Map<string, string>} Sources  File path → its text, scope removed. */

/** @param {string} repo @param {string[]} args */
const git = (repo, args) =>
  execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

/**
 * `text` with its package scope taken out: `@gate/logger` and `@torn/logger` both
 * read `@/logger`.
 *
 * @param {string} text
 * @param {string} scope  `@gate`
 */
export const withoutScope = (text, scope) => text.replaceAll(`${scope}/`, '@/');

/**
 * The core packages' files on `origin/main` of the checkout at `repo`, without what
 * is each repository's own. Throws when it cannot be fetched or read.
 *
 * @param {string} repo
 * @returns {Sources}
 */
export function coreSources(repo) {
  git(repo, ['fetch', '--quiet', 'origin', 'main']);
  const { name } = JSON.parse(git(repo, ['show', `${REF}:packages/logger/package.json`]));
  const scope = name.slice(0, name.indexOf('/'));
  const files = git(repo, ['ls-tree', '-r', '--name-only', REF, '--', ...PACKAGES]);
  return new Map(
    files
      .split('\n')
      .filter((file) => file !== '' && !isOwn(file))
      .map((file) => [file, withoutScope(git(repo, ['show', `${REF}:${file}`]), scope)]),
  );
}

/**
 * The files that differ between the two, one side missing included. A child with no
 * file of the optional package is not behind on it.
 *
 * @param {Sources} parent
 * @param {Sources} child
 */
export function drifted(parent, child) {
  const names = [...new Set([...parent.keys(), ...child.keys()])].sort();
  const hasOptional = [...child.keys()].some((name) => name.startsWith(OPTIONAL));
  return names
    .filter((name) => hasOptional || !name.startsWith(OPTIONAL))
    .filter((name) => parent.get(name) !== child.get(name));
}

/**
 * @param {Sources} parent
 * @param {string} repo
 * @returns {{ state: 'in sync' | 'drifted' | 'not checked', detail: string }}
 */
export function checkChild(parent, repo) {
  let child;
  try {
    child = coreSources(repo);
  } catch (cause) {
    const lines = String(cause instanceof Error ? cause.message : cause).split('\n');
    return { state: 'not checked', detail: lines[1] || String(lines[0]) };
  }
  const files = drifted(parent, child);
  if (files.length > 0) return { state: 'drifted', detail: files.join(', ') };
  return { state: 'in sync', detail: '' };
}

/** @param {readonly string[]} states */
export function exitCode(states) {
  if (states.includes('drifted')) return 1;
  return states.includes('not checked') ? 2 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const beside = resolve(process.argv[2] ?? `${ROOT}/..`);
  const parent = coreSources(ROOT);
  const states = CHILDREN.map((name) => {
    const { state, detail } = checkChild(parent, resolve(beside, name));
    console.log(`${name}: ${state}${detail && ` (${detail})`}`);
    return state;
  });
  process.exitCode = exitCode(states);
}
