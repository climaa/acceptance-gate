// @ts-check
//
// Which files are core, and how two copies of one are compared: file for file, but for
// the package scope. `scripts/core-sync.mjs` reads every child with it, from this
// repository; `core-lock.mjs` holds one child to it, from inside that child's gate.
import { execFileSync } from 'node:child_process';

/** What a repository has merged: a comparison never reads another one's working tree. */
export const REF = 'origin/main';

/** The packages compared: `CORE_PACKAGES` of apps/census, which a test holds this to. */
export const PACKAGES = [
  'packages/e2e-kit',
  'packages/logger',
  'packages/manual-kit',
  'packages/next-kit',
  'packages/storybook-kit',
  'packages/tsconfig',
  'packages/ui',
  'packages/visual-diff',
];

/** The folders outside `packages/` that are core too. */
export const FOLDERS = ['.claude/skills/pixel-perfect-session', '.sandcastle', 'scripts'];

export const ROOTS = [...PACKAGES, ...FOLDERS];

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
  'scripts/gate/core-lock.json',
  'scripts/gate/crap-frozen.json',
  'scripts/gate/project.mjs',
  '.sandcastle/Dockerfile.project',
  '.sandcastle/agent-docs/PROJECT_STANDARDS.md',
  '.sandcastle/project.mts',
  '.claude/skills/pixel-perfect-session/PROJECT.md',
]);

/** The script that reads every child, which only the repository they copy from has. */
export const PARENT_MARK = 'scripts/core-sync.mjs';

const PARENT_ONLY = new Set([PARENT_MARK, 'scripts/__tests__/core-sync.test.ts']);

/** @param {string} file */
export const isCompared = (file) =>
  !OWN.has(file) &&
  !PARENT_ONLY.has(file) &&
  !file.endsWith('/package.json') &&
  !file.startsWith('packages/visual-diff/__baselines__/');

/** @typedef {Map<string, string>} Sources  File path → its text, scope removed. */

/** @param {string} repo @param {string[]} args @param {string} [input] */
const gitBytes = (repo, args, input = '') =>
  execFileSync('git', ['-C', repo, ...args], {
    input,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

/** @param {string} repo @param {string[]} args */
export const git = (repo, args) => gitBytes(repo, args).toString('utf8');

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
 * `text` with its package scope taken out: `@gate/logger` reads `@/logger`, and so does
 * a child's. A core file therefore never names another repository's scope.
 *
 * @param {string} text
 * @param {string} scope  `@gate`
 */
export const withoutScope = (text, scope) => text.replaceAll(`${scope}/`, '@/');

/** The package whose name gives a repository's scope. */
export const NAMED_BY = 'packages/logger/package.json';

/** The scope of the repository whose `NAMED_BY` reads `manifest`. @param {string} manifest */
export function scopeOf(manifest) {
  const { name } = JSON.parse(manifest);
  return name.slice(0, name.indexOf('/'));
}

/**
 * The core's files on `origin/main` of the checkout at `repo`, without what
 * is each repository's own. Throws when it cannot be fetched or read.
 *
 * @param {string} repo
 * @returns {Sources}
 */
export function coreSources(repo) {
  git(repo, ['fetch', '--quiet', 'origin', 'main']);
  const scope = scopeOf(git(repo, ['show', `${REF}:${NAMED_BY}`]));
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
