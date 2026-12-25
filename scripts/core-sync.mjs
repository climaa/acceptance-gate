// @ts-check
//
// Every child project keeps a copy of the core packages (CONTEXT.md, _core
// package_) and of the scripts, the Sandcastle orchestrator and the pixel perfect
// skill. A copy is meant to be this repository's file for file but for the package
// scope: what a repository answers for itself stands in a file of its own (`OWN` in
// `gate/core-files.mjs`), and a script only one project needs lives in its `tools/`.
// Nothing else says so when a fix reaches one copy and not the rest, which is how
// four versions of `bugsink.ts` came to exist.
//
//   node scripts/core-sync.mjs           each child checked out beside this one
//   node scripts/core-sync.mjs <dir>     each child checked out under <dir>
//
// It compares `origin/main` of each, fetched first, never a working tree. Run it
// by hand after a port and at a release. It is not in the gate: the children are
// private and CI cannot read them. A child it could not read is "not checked",
// never "in sync". That no core file was edited in a child is its own gate's to
// say, from the lock the port writes (`gate/core-lock.mjs`).
//
// Exit 0: every child in sync. 1: at least one drifted. 2: none drifted, but at
// least one was not checked.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { byRoot, coreSources, drifted } from './gate/core-files.mjs';

/** @typedef {import('./gate/core-files.mjs').Sources} Sources */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** PROJECT_INDEX.md, _Child projects_. */
export const CHILDREN = [
  'mape-tournament',
  'portafolio',
  'trucutru',
  'jardinero-gerad',
  'torn',
  'pension-imss',
];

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
  if (files.length > 0) return { state: 'drifted', detail: byRoot(files) };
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
    console.log(`${name}: ${state}${detail && `\n  ${detail}`}`);
    return state;
  });
  process.exitCode = exitCode(states);
}
