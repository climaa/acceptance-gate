// The pull requests an earlier run left open: landed before the first plan, and
// named at the end when one is still there.
//
// The merge phase lands only the branches its own iteration finished, and the
// stranded-branch rescue skips a branch that has an open PR, so nothing looked at
// a leftover again. On 2026-12-29, in a child project, two runs planned issues
// blocked by four such PRs, skipped the PRs in every iteration and exited 0. Only
// their CHANGELOG.md conflicted, which the queue resolves by itself.
//
// A PR is a run's own by its head branch, as in the merge phase: here, any branch
// of this repository in the pipeline's grammar. A draft, or one whose issue is on
// hold, is a person's pause: left alone, named at the end, and no failure of the
// run. One whose issue gh could not read is left alone too, since it may be on
// hold, but it counts as still open.
//
// Every effect arrives through OpenPrDeps.

import { parseIssueIdFromBranch } from './sandcastle-git-parse.mts';
import type { probeIssue } from './sandcastle-git.mts';
import { HOLD_LABEL, hasHoldLabel } from './sandcastle-noop-issues.mts';
import type { listOpenPrs, refreshQueuedPrs } from './sandcastle-pr-queue-gh.mts';
import type { QueuedPr } from './sandcastle-pr-queue.mts';

export type OpenPrDeps = {
  /** Every open PR on the base branch, or null when gh could not say. */
  listOpenPrs: typeof listOpenPrs;
  /** The merge phase's queue: its rules, its log and its pass cap. */
  refreshQueuedPrs: typeof refreshQueuedPrs;
  probeIssue: typeof probeIssue;
};

/** One open PR and, where there is something to say of it, why it is open. */
export type OpenPr = { number: number; branch: string; reason: string };

type Standing = 'own' | 'paused' | 'unread';

function standingOf(
  pr: QueuedPr,
  issueId: string,
  probe: OpenPrDeps['probeIssue'],
): { standing: Standing; reason: string } {
  if (pr.isDraft) return { standing: 'paused', reason: 'it is a draft' };
  const issue = probe(issueId);
  if (issue.kind !== 'ok') {
    return {
      standing: 'unread',
      reason: `could not read whether #${issueId} is on hold`,
    };
  }
  return hasHoldLabel(issue.value.labels)
    ? { standing: 'paused', reason: `#${issueId} is on hold (${HOLD_LABEL})` }
    : { standing: 'own', reason: `merge state ${pr.mergeStateStatus}` };
}

/** The run's own PRs among `prs`, by what the run may do with each. */
function sortOwnPrs(
  prs: readonly QueuedPr[],
  probe: OpenPrDeps['probeIssue'],
): Record<Standing, OpenPr[]> {
  const sorted: Record<Standing, OpenPr[]> = { own: [], paused: [], unread: [] };
  for (const pr of prs) {
    const issueId = parseIssueIdFromBranch(pr.branch);
    if (issueId === null) continue;
    const { standing, reason } = standingOf(pr, issueId, probe);
    sorted[standing].push({ number: pr.number, branch: pr.branch, reason });
  }
  return sorted;
}

/**
 * Land what an earlier run left open, through the merge phase's queue. Never
 * throws, and never stops the run: what the queue cannot land it names itself.
 * Returns whether any PR may still be open, so a run that saw none and opens none
 * has nothing to ask at its end.
 */
export async function landLeftoverPrs(
  deps: OpenPrDeps,
  abortSignal: AbortSignal,
): Promise<boolean> {
  const prs = deps.listOpenPrs();
  if (prs === null) {
    console.warn(
      '  ⚠ could not list the open pull requests; planning without landing any an earlier run left',
    );
    return true;
  }
  const { own, paused, unread } = sortOwnPrs(prs, deps.probeIssue);
  for (const { number, branch, reason } of [...paused, ...unread]) {
    console.log(`  ⏸ PR #${number} (${branch}) left alone: ${reason}.`);
  }
  if (own.length > 0) {
    const numbers = own.map(({ number }) => `#${number}`).join(', ');
    console.log(`\nAn earlier run left ${own.length} pull request(s) open: ${numbers}.`);
    await deps.refreshQueuedPrs(
      own.map(({ branch }) => branch),
      abortSignal,
    );
  }
  return own.length + paused.length + unread.length > 0;
}

/** The run's own PRs open right now, or null when gh could not list them. */
export function ownPrsStillOpen(
  deps: Pick<OpenPrDeps, 'listOpenPrs' | 'probeIssue'>,
): { open: OpenPr[]; paused: OpenPr[] } | null {
  const prs = deps.listOpenPrs();
  if (prs === null) return null;
  const { own, paused, unread } = sortOwnPrs(prs, deps.probeIssue);
  return { open: [...own, ...unread], paused };
}
