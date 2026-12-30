// Preflight: refuse to start from a checkout whose pipeline is out of date.
//
// A run executes the `.sandcastle/` and `scripts/gate/` of the checkout it was
// started in, and nothing compared them with `origin/main`. On 2026-12-29 a run
// in a child project left four finished PRs open for two and a half hours: it
// had used a merge queue `main` had replaced the day before. refreshBase()
// cannot stand in for this: it moves the files, if it moves them at all, once
// this process has already loaded the old ones.
//
// A file is stale when `origin/main` changed it since this checkout forked AND
// the working tree does not hold that content. The first half alone would refuse
// a branch whose PR was squash-merged; the second alone would refuse one that is
// ahead. Both ask git for tracked paths, so an ignored file is never compared.
//
// It never updates the checkout: that may hold someone's work.

import { BASE_BRANCH } from './sandcastle-config.mts';
import { execOrNull, gitOk, refreshEnv } from './sandcastle-git.mts';

const PIPELINE_PATHS = ['.sandcastle', 'scripts/gate'];
const REMOTE_BASE = `refs/remotes/origin/${BASE_BRANCH}`;

/** The pipeline files `git diff` names for `range`, or null when git failed.
 *  Renames are off so both of a rename's paths are listed. */
function changedFiles(cwd: string, range: string): string[] | null {
  const out = execOrNull(
    `git diff -z --name-only --no-renames ${range} -- ${PIPELINE_PATHS.join(' ')}`,
    { cwd, stdio: 'pipe', env: refreshEnv() },
  );
  return out === null ? null : out.split('\0').filter(Boolean);
}

/** The files `origin/main` holds a newer version of, or null when git failed. */
function staleFiles(cwd: string): string[] | null {
  const changedOnBase = changedFiles(cwd, `HEAD...${REMOTE_BASE}`);
  const differHere = changedFiles(cwd, REMOTE_BASE);
  if (changedOnBase === null || differHere === null) return null;
  return changedOnBase.filter((file) => differHere.includes(file));
}

export interface RefuseStaleCheckoutOptions {
  env?: Record<string, string | undefined>;
  logger?: Pick<Console, 'error' | 'warn'>;
  exit?: (code: number) => void;
}

/** Prints the refusal and exits 1 when `origin/main` holds a newer pipeline than
 *  the checkout at `cwd`; else returns. What it cannot read, it only warns about. */
export function refuseStaleCheckout(
  cwd: string,
  options: RefuseStaleCheckoutOptions = {},
): void {
  const { env = process.env, logger = console, exit = process.exit } = options;
  if (!gitOk(cwd, ['fetch', '-q', 'origin', BASE_BRANCH])) {
    logger.warn(
      `  ⚠ could not fetch origin/${BASE_BRANCH}; ` +
        'starting without knowing whether this checkout is out of date',
    );
    return;
  }
  const stale = staleFiles(cwd);
  if (stale === null) {
    logger.warn(
      `  ⚠ could not compare ${PIPELINE_PATHS.join(' and ')} with origin/${BASE_BRANCH}; ` +
        'starting without knowing whether this checkout is out of date',
    );
    return;
  }
  if (stale.length === 0) return;

  const list = stale.map((file) => `  ${file}`).join('\n');
  if (env.SANDCASTLE_ALLOW_STALE === '1') {
    logger.warn(
      `  ⚠ SANDCASTLE_ALLOW_STALE=1: starting although origin/${BASE_BRANCH} holds ` +
        `a newer version of these pipeline files:\n${list}`,
    );
    return;
  }
  logger.error(
    `Refusing to start: origin/${BASE_BRANCH} holds a newer version of these pipeline ` +
      `files than this checkout.\n${list}\n` +
      'Bring them up to date, then rerun `pnpm sandcastle`:\n' +
      `  git merge origin/${BASE_BRANCH}`,
  );
  exit(1);
}
