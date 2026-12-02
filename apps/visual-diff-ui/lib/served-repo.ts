import * as fs from 'node:fs';
import * as path from 'node:path';
import { baselinesPath } from './baselines';
import { WORKSPACE_MARKER, repoRoot } from './git';
import { DIFFER_DIR } from './served-config';

/**
 * The served repository: the checkout whose boards, baselines and Storybook this
 * console reads. One resolver, so every read of "the repo" asks the same place.
 *
 * Unset, `VISUAL_DIFF_SERVED_ROOT` changes nothing: the root is the checkout this
 * console sits in, found by walking up from the working directory, and the design
 * boards stay off `process.cwd()` two levels up — the paths `repoRoot()` and the
 * old `DESIGN_EXPORTS_DIR` answered, so `pnpm dev`, the e2e suite and a deployment
 * behave as they did. Set, it names another checkout, and every path follows it.
 *
 * The console's own files — its fixtures, its fonts, `capture-set.mjs` — are not
 * the served repository's and never come from here.
 */

/** The variable that names a served repository. Read here and, at build time, by
 *  `scripts/served-root.mjs`; both apply the same marker rule. */
export const SERVED_ROOT_ENV = 'VISUAL_DIFF_SERVED_ROOT';

const DESIGNS = path.join('designs', 'exports');

export interface ServedRepo {
  /** The checkout's root, or null when there is none — no checkout around the
   *  console, or a named directory that is not one. */
  root: string | null;
  /** Where the design boards are, or null for a named directory that is not a
   *  checkout. Never null when nothing is named: a deployment has its boards
   *  traced off `process.cwd()` even where it may lack the workspace marker. */
  designsDir: string | null;
  /** The committed corpus, or null without a root. */
  baselinesDir: string | null;
  /** The served repository's differ — `visual-diff.config.json`'s `differ` under
   *  the root — or null without a root. */
  differDir: string | null;
  /** Whether `VISUAL_DIFF_SERVED_ROOT` named the repository. Unnamed, the console
   *  runs the differ it was installed with, exactly as before (lib/differ.ts). */
  named: boolean;
}

/**
 * A named root counts only when it holds the workspace marker `repoRoot()` walks
 * to. A variable pointing anywhere else answers null, never the console's own
 * repository: serving the parent's boards under a child's name would be a claim
 * about a repository nobody asked for.
 */
function namedRoot(value: string): string | null {
  const root = path.resolve(value);

  return fs.existsSync(path.join(root, WORKSPACE_MARKER)) ? root : null;
}

function resolve(named: string | undefined, cwd: string): ServedRepo {
  if (named) {
    const root = namedRoot(named);

    return {
      root,
      designsDir: root && path.join(root, DESIGNS),
      baselinesDir: root && baselinesPath(root),
      differDir: root && path.join(root, DIFFER_DIR),
      named: true,
    };
  }

  const root = repoRoot(cwd);

  return {
    root,
    designsDir: path.join(cwd, '..', '..', DESIGNS),
    baselinesDir: root && baselinesPath(root),
    differDir: root && path.join(root, DIFFER_DIR),
    named: false,
  };
}

/**
 * The memoised answer for the process's own environment and working directory,
 * and the key it is the answer for. Only the defaults are memoised, for the
 * reason `repoRoot()` gives: a caller passing its own `env` or `cwd` is probing,
 * and may still be building what it probes. Keyed on both, so a changed variable
 * or a `process.chdir` is answered afresh.
 */
let memoKey: string | undefined;
let memo: ServedRepo | undefined;

/** Only the one variable is read; a plain record is enough to probe with. */
type Env = Readonly<Record<string, string | undefined>>;

export function servedRepo(
  env: Env = process.env,
  cwd: string = process.cwd(),
): ServedRepo {
  const named = env[SERVED_ROOT_ENV] || undefined;
  if (env !== process.env || cwd !== process.cwd()) return resolve(named, cwd);

  const key = `${named ?? ''}\0${cwd}`;
  if (memo === undefined || memoKey !== key) {
    memo = resolve(named, cwd);
    memoKey = key;
  }

  return memo;
}
