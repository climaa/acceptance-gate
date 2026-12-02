// The served repository's differ, as next.config.mjs points the build at it (D8).
//
// The console imports its differ by package name, `@gate/visual-diff/<subpath>`. A
// child's differ has another name (`@pension/visual-diff`, `@grm/visual-diff`…), so it
// is found by path — `visual-diff.config.json`'s `differ` — and the console's import
// is aliased to that path at build, one alias per `distDir`. Only `policy` is aliased:
// it is pure and compiled into both bundles, the client's and the server's. The
// modules that reach pngjs, pixelmatch and playwright stay out of every bundle and are
// loaded at request time from the same directory by `lib/differ.ts`.
//
// With `VISUAL_DIFF_SERVED_ROOT` unset nothing here runs: no alias, no change.
import { readFileSync } from 'node:fs';
import { join, parse, relative, resolve, sep } from 'node:path';

/** The name the console imports its differ by, whichever repository's it is. */
export const DIFFER_PACKAGE = '@gate/visual-diff';

/** The one subpath compiled into the bundles (see the header). */
export const ALIASED_SUBPATHS = ['./policy'];

/** The file a differ's `exports` maps `subpath` to, absolute, under `differDir`. */
export function differExport(differDir, subpath) {
  const manifest = JSON.parse(readFileSync(join(differDir, 'package.json'), 'utf8'));
  const target = manifest.exports?.[subpath];
  if (typeof target !== 'string')
    throw new Error(`${differDir}/package.json does not export ${subpath}`);

  return resolve(differDir, target);
}

/**
 * The aliases a build for `root` takes: `@gate/visual-diff/policy` → the served
 * differ's policy file, relative to `consoleDir` and `./`-prefixed. Turbopack reads a
 * `./` value as a path from the app's own directory — measured: the same path
 * relative to `turbopack.root` was silently ignored and the console's own policy
 * bundled instead — and an absolute one is not documented.
 */
export function differAliases(root, config, consoleDir) {
  const differDir = resolve(root, config.differ);

  return Object.fromEntries(
    ALIASED_SUBPATHS.map((subpath) => {
      const file = relative(consoleDir, differExport(differDir, subpath));

      return [`${DIFFER_PACKAGE}/${subpath.slice(2)}`, `./${file.split(sep).join('/')}`];
    }),
  );
}

/**
 * The deepest directory holding both `a` and `b`. Turbopack refuses a file outside
 * its `root`, so a build of the console for another checkout needs a root that
 * holds the console's workspace and the served one.
 */
export function commonRoot(a, b) {
  const first = resolve(a).split(sep);
  const second = resolve(b).split(sep);
  let shared = 0;
  while (shared < first.length && first[shared] === second[shared]) shared += 1;

  const joined = first.slice(0, shared).join(sep);

  return joined === '' ? parse(resolve(a)).root : joined;
}
