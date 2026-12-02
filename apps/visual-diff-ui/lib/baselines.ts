import * as fs from 'node:fs';
import * as path from 'node:path';
import { cacheLife } from 'next/cache';
import { lastCommit } from './git';
import { setDirOf } from './paths';

/**
 * The committed baseline corpus, offered as something to compare against.
 *
 * `packages/visual-diff/__baselines__` is what CI compares every pull request
 * against, and it is laid out exactly like a capture set — `<variantKey>.png`,
 * one per cell of the matrix. So a reviewer who has just captured can compare
 * against the corpus itself rather than against yesterday's capture, which is the
 * question a daily run is actually asking.
 *
 * It is NOT a capture set, and this module keeps the two apart on purpose:
 *
 *  - it lives in the CHECKOUT, not in the data directory, so no instance owns it;
 *  - this console never writes it, and no longer writes any corpus at all: the
 *    committed one is changed by a commit — which is why the console offers no
 *    way to delete it and refuses if asked anyway;
 *  - its provenance is a commit rather than a branch and a working tree.
 *
 * A deployment has no git, but it does have the corpus: next.config.mjs
 * traces it into the function beside the workspace marker `repoRoot()` walks up
 * to, and inlines the commit that accepted it. An instance whose corpus is not
 * there says nothing rather than inventing one.
 */

/**
 * The label the corpus answers to.
 *
 * Legal under `SetLabelSchema` (`/^[A-Za-z0-9][A-Za-z0-9.-]*$/`, which is why it
 * is not the directory's own `__baselines__`) so the compare pickers and
 * `POST /api/jobs` need no special case to name it. Reserved rather than merely
 * conventional: `freeLabel` treats it as taken, so a capture called `baselines`
 * becomes `baselines-2` instead of shadowing the corpus in the pickers.
 */
export const CANONICAL_LABEL = 'baselines';

/** Repo-root-relative, and the same path `policy.PATHS.baselines` names — that
 *  constant is not exported through this app's declarations, and a second
 *  spelling of it is a drift waiting to happen, so the suite pins them together. */
const BASELINES = path.join('packages', 'visual-diff', '__baselines__');

/** The stamp the corpus carries beside its shots. Not a shot, so not counted as
 *  one — and skipped by name where the shots are read. */
export const BASELINE_ENV = 'BASELINE_ENV.json';

export const baselinesPath = (root: string): string => path.join(root, BASELINES);

/**
 * Where one label's shots are, for a reader that has only a URL segment.
 *
 * The corpus is the one label whose shots do not live in the data directory, and
 * this is the single place that knows it — `lib/runner.ts`'s compare path reads
 * the same answer through here rather than keeping a second copy of the rule.
 *
 * `root` is an argument rather than a `repoRoot()` call inside, for the reason
 * `readCanonicalSet` states: a cached reader keys on what it is passed, and a
 * directory resolved in here would not join that key.
 *
 * Null rather than a throw, because both callers on the read path owe a 404 —
 * a label that is not one, a label that climbed out of the data directory, and
 * a corpus with no checkout behind it are all "no such set" to a reader.
 */
export function setShotsDir(
  dataDir: string,
  root: string | null,
  label: string,
): string | null {
  if (label !== CANONICAL_LABEL) return setDirOf(dataDir, label);

  return root ? baselinesPath(root) : null;
}

export interface CanonicalSet {
  label: string;
  /** The commit that last accepted the corpus, short. */
  sha: string | null;
  /** That commit's date, `YYYY-MM-DD`, or null when git could not say. */
  acceptedAt: string | null;
  /** How many shots are in it. */
  stories: number;
  /** Bytes on disk, for the same column the capture sets show a size in. */
  bytes: number;
}

const PNG = '.png';

/**
 * The build's stamp, `<short sha> <YYYY-MM-DD>` — what a deployment knows about
 * the accepting commit when git is not there to ask. Anything else, the empty
 * stamp a build that could not read git writes included, is null: the card
 * draws a dash rather than a guess.
 */
export function parseStamp(
  stamp: string | undefined,
): { sha: string; date: string } | null {
  const match = /^([0-9a-f]{7,40}) (\d{4}-\d{2}-\d{2})$/.exec(stamp ?? '');

  const [, sha, date] = match ?? [];

  return sha && date ? { sha, date } : null;
}

/** Git when this is a checkout, the build's stamp when it is not. */
function acceptedBy(root: string): { sha: string; date: string } | null {
  return (
    lastCommit(root, BASELINES) ?? parseStamp(process.env.VISUAL_DIFF_BASELINES_ACCEPTED)
  );
}

/**
 * The corpus as a row, or null when there is none to read.
 *
 * Null covers three cases and deliberately does not distinguish them, because
 * the answer on screen is the same for all: no checkout, no
 * `__baselines__` directory, or a directory holding no shots. Any of them is a
 * console with nothing canonical to compare against.
 *
 * Cached, because the uncached version ran on every dashboard render and spent
 * ~54 ms of it inside a SYNCHRONOUS `git log` (measured against this repo's own
 * 144-shot corpus; the directory walk beside it costs under 3 ms). Synchronous
 * means the whole event loop, so that cost was paid by every request in flight
 * alongside it — the job poller and every shot the report page was fetching.
 *
 * `cacheLife('seconds')` rather than anything longer: the corpus lives in the
 * checkout, so a `git pull` between two page loads changes what it holds, and
 * that freshness is the reason this was uncached to begin with. A second of
 * staleness on a commit date buys back the other ~59 renders.
 *
 * No `cacheTag`, unlike every reader in lib/data.ts, and the absence is the
 * point: those tags exist so a MUTATION can retire what it moved, and this
 * console performs no mutation that reaches the committed corpus — this
 * directory is changed by a commit. There is nothing to purge it from.
 *
 * `root` is an argument with no default for the reason lib/data.ts states for
 * `dataDir`: `use cache` keys on the arguments it is passed, so a directory
 * resolved INSIDE would not join the key and every caller would share one
 * entry. The caller resolves it — `servedRepo().root`, memoised for `process.cwd()`.
 */
export async function readCanonicalSet(
  root: string | null,
): Promise<CanonicalSet | null> {
  'use cache';
  cacheLife('seconds');

  if (!root) return null;

  const dir = baselinesPath(root);

  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }

  const shots = names.filter((name) => name.endsWith(PNG));
  if (shots.length === 0) return null;

  const bytes = shots.reduce(
    (total, name) => total + fs.statSync(path.join(dir, name)).size,
    0,
  );
  const commit = acceptedBy(root);

  return {
    label: CANONICAL_LABEL,
    sha: commit?.sha ?? null,
    acceptedAt: commit?.date ?? null,
    stories: shots.length,
    bytes,
  };
}
