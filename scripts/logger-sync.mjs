// @ts-check
//
// packages/logger is copied into every child project, and its `src/` is meant to
// be the same file for file but for the package scope. Nothing else says so when
// a fix reaches one copy and not the rest, which is how four versions of
// `bugsink.ts` came to exist.
//
//   node scripts/logger-sync.mjs           each child checked out beside this one
//   node scripts/logger-sync.mjs <dir>     each child checked out under <dir>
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
const PACKAGE = 'packages/logger';
const REF = 'origin/main';

/** PROJECT_INDEX.md, _Child projects_. */
export const CHILDREN = [
  'mape-tournament',
  'portafolio',
  'trucutru',
  'jardinero-gerad',
  'torn',
  'pension-imss',
];

/** @typedef {Map<string, string>} Sources  File name → its text, scope removed. */

/** @param {string} repo @param {string[]} args */
const git = (repo, args) =>
  execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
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
 * The logger's sources on `origin/main` of the checkout at `repo`. Throws when it
 * cannot be fetched or read.
 *
 * @param {string} repo
 * @returns {Sources}
 */
export function loggerSources(repo) {
  git(repo, ['fetch', '--quiet', 'origin', 'main']);
  const { name } = JSON.parse(git(repo, ['show', `${REF}:${PACKAGE}/package.json`]));
  const scope = name.slice(0, name.indexOf('/'));
  const files = git(repo, ['ls-tree', '-r', '--name-only', REF, `${PACKAGE}/src/`]);
  return new Map(
    files
      .split('\n')
      .filter(Boolean)
      .map((file) => [
        file.slice(`${PACKAGE}/src/`.length),
        withoutScope(git(repo, ['show', `${REF}:${file}`]), scope),
      ]),
  );
}

/**
 * The files that differ between the two, one side missing included.
 *
 * @param {Sources} parent
 * @param {Sources} child
 */
export function drifted(parent, child) {
  const names = [...new Set([...parent.keys(), ...child.keys()])].sort();
  return names.filter((name) => parent.get(name) !== child.get(name));
}

/**
 * @param {Sources} parent
 * @param {string} repo
 * @returns {{ state: 'in sync' | 'drifted' | 'not checked', detail: string }}
 */
export function checkChild(parent, repo) {
  let child;
  try {
    child = loggerSources(repo);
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
  const parent = loggerSources(ROOT);
  const states = CHILDREN.map((name) => {
    const { state, detail } = checkChild(parent, resolve(beside, name));
    console.log(`${name}: ${state}${detail && ` (${detail})`}`);
    return state;
  });
  process.exitCode = exitCode(states);
}
