// @ts-check
//
// Every child project keeps a copy of the core packages (CONTEXT.md, _core
// package_) and of the scripts, the Sandcastle orchestrator and the pixel perfect
// skill. A copy is meant to be this repository's file for file but for the package
// scope: what a repository answers for itself stands in a file of its own (`OWN`),
// and a script only one project needs lives in its `tools/`. Nothing else says so
// when a fix reaches one copy and not the rest, which is how four versions of
// `bugsink.ts` came to exist.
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
  'packages/e2e-kit',
  'packages/logger',
  'packages/manual-kit',
  'packages/storybook-kit',
  'packages/tsconfig',
  'packages/ui',
  'packages/visual-diff',
];

/** The folders outside `packages/` that are core too. */
export const FOLDERS = ['.claude/skills/pixel-perfect-session', '.sandcastle', 'scripts'];

const ROOTS = [...PACKAGES, ...FOLDERS];

/** Copied only by a child that has a manual, so a child without one is not behind. */
const OPTIONAL = 'packages/manual-kit/';

/**
 * What each repository states for itself inside the core: its versions, its coverage
 * floors, its baselines, and its answers to the gate, the boards and a run.
 */
const OWN = new Set([
  'packages/logger/vitest.config.ts',
  'packages/manual-kit/vitest.config.ts',
  'packages/visual-diff/src/project.mjs',
  'packages/visual-diff/src/__tests__/project.test.mjs',
  'scripts/board-integrity/project.mjs',
  'scripts/gate/crap-frozen.json',
  'scripts/gate/project.mjs',
  '.sandcastle/Dockerfile.project',
  '.sandcastle/agent-docs/PROJECT_STANDARDS.md',
  '.sandcastle/project.mts',
  '.claude/skills/pixel-perfect-session/PROJECT.md',
]);

/** This script, which only the repository the others copy from can use. */
const PARENT_ONLY = new Set([
  'scripts/core-sync.mjs',
  'scripts/__tests__/core-sync.test.ts',
]);

/** @param {string} file */
const isCompared = (file) =>
  !OWN.has(file) &&
  !PARENT_ONLY.has(file) &&
  !file.endsWith('/package.json') &&
  !file.startsWith('packages/visual-diff/__baselines__/');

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

/** @param {string} repo @param {string[]} args @param {string} [input] */
const gitBytes = (repo, args, input = '') =>
  execFileSync('git', ['-C', repo, ...args], {
    input,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

/** @param {string} repo @param {string[]} args */
const git = (repo, args) => gitBytes(repo, args).toString('utf8');

/**
 * Each file's text on `origin/main`, read by one git process: seven repositories of
 * several hundred files each would otherwise start one apiece.
 *
 * @param {string} repo @param {string[]} files @returns {Sources}
 */
function textsOf(repo, files) {
  const wanted = files.map((file) => `${REF}:${file}\n`).join('');
  const out = gitBytes(repo, ['cat-file', '--batch'], wanted);
  let at = 0;
  return new Map(
    files.map((file) => {
      // `<object> blob <size>`, the bytes, and a newline git adds.
      const start = out.indexOf(10, at) + 1;
      const size = Number(out.toString('utf8', at, start).trim().split(' ').at(-1));
      at = start + size + 1;
      return [file, out.toString('utf8', start, start + size)];
    }),
  );
}

/**
 * `text` with its package scope taken out: `@gate/logger` and `@torn/logger` both
 * read `@/logger`.
 *
 * @param {string} text
 * @param {string} scope  `@gate`
 */
export const withoutScope = (text, scope) => text.replaceAll(`${scope}/`, '@/');

/**
 * The core's files on `origin/main` of the checkout at `repo`, without what
 * is each repository's own. Throws when it cannot be fetched or read.
 *
 * @param {string} repo
 * @returns {Sources}
 */
export function coreSources(repo) {
  git(repo, ['fetch', '--quiet', 'origin', 'main']);
  const { name } = JSON.parse(git(repo, ['show', `${REF}:packages/logger/package.json`]));
  const scope = name.slice(0, name.indexOf('/'));
  const files = git(repo, ['ls-tree', '-r', '--name-only', REF, '--', ...ROOTS])
    .split('\n')
    .filter((file) => file !== '' && isCompared(file));
  return new Map(
    [...textsOf(repo, files)].map(([file, text]) => [file, withoutScope(text, scope)]),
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

/** `files` told by the package or folder each is in: one line of them reads as nothing.
 *  @param {string[]} files */
export const byRoot = (files) =>
  ROOTS.flatMap((root) => {
    const inside = files.filter((file) => file.startsWith(`${root}/`));
    const names = inside.map((file) => file.slice(root.length + 1)).join(', ');
    return inside.length === 0 ? [] : [`${root} (${inside.length}): ${names}`];
  }).join('\n  ');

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
