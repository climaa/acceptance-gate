// Reading the repository's board files: what git tracks of them, and their JSON.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VARIABLES_SOURCE, isLibrary } from './board-file.mjs';
import { sizeScaleDeclared } from './raw-values.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/**
 * The names of the files directly in `dir` that `git ls-files <args>` lists,
 * sorted. `-z`, so a name outside ASCII comes back as itself and not quoted.
 *
 * @param {string} root  The repository's top level.
 * @param {string} dir  Absolute, under `root`.
 * @param {string[]} [args]
 * @returns {string[]}
 */
export function gitNamesIn(root, dir, args = []) {
  const out = execFileSync('git', ['ls-files', '-z', ...args, '--', dir], {
    cwd: root,
    encoding: 'utf8',
  });
  return out
    .split('\0')
    .filter((path) => path !== '')
    .map((path) => relative(dir, join(root, path)))
    .filter((name) => !name.includes(sep))
    .sort();
}

/**
 * What git makes of the files directly in `dir`: `tracked` and on disk, the ones
 * read; `deleted` from disk while still tracked; and `untracked`, not gitignored.
 *
 * @param {string} root @param {string} dir
 * @returns {{ tracked: string[], deleted: string[], untracked: string[] }}
 */
export function filesIn(root, dir) {
  const deleted = gitNamesIn(root, dir, ['--deleted']);
  return {
    tracked: gitNamesIn(root, dir).filter((name) => !deleted.includes(name)),
    deleted,
    untracked: gitNamesIn(root, dir, ['--others', '--exclude-standard']),
  };
}

const isPen = (name) => name.endsWith('.pen');
const stemOf = (name) => name.slice(0, -'.pen'.length);

/**
 * Every tracked board file, parsed, by stem; one sentence for each tracked board
 * that is deleted or is not JSON, keyed by its file name.
 *
 * @param {string} root
 */
export function loadBoards(root) {
  const designs = join(root, 'designs');
  const pens = filesIn(root, designs);
  /** @type {Record<string, any>} */
  const documents = {};
  /** @type {Record<string, string>} */
  const unreadable = {};

  for (const name of pens.tracked.filter(isPen)) {
    try {
      documents[stemOf(name)] = readJson(join(designs, name));
    } catch (error) {
      unreadable[name] = `is not readable JSON (${/** @type {Error} */ (error).message})`;
    }
  }
  for (const name of pens.deleted.filter(isPen)) {
    unreadable[name] = 'is deleted but still tracked: `git rm` it or restore it';
  }

  return {
    stems: Object.keys(documents),
    listed: pens.tracked
      .filter(isPen)
      .map(stemOf)
      .filter((stem) => !isLibrary(stem)),
    documents,
    unreadable,
    untracked: pens.untracked.filter(isPen),
    sizes: sizeScaleDeclared(documents[VARIABLES_SOURCE]?.variables),
  };
}
