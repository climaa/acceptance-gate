// `gh` wiring for the PR-queue reconciler. The rules it drives are pure and
// unit-tested in sandcastle-pr-queue.mts; this is the thin IO half, the same
// split sandcastle-git.mts / sandcastle-git-parse.mts already use.
//
// Every write here is scoped to the head branches THIS run owns: a PR opened by
// a human, on a branch no issue in this batch produced, is never written to.
import { execFileSync, execSync } from 'node:child_process';
import { hostMergeIO, resolveDirtyBranch } from './sandcastle-additive-merge.mts';
import { LANDING } from './project.mts';
import { BASE_BRANCH } from './sandcastle-config.mts';
import {
  type Landing,
  type QueueGateway,
  type QueueOutcome,
  type QueuedPr,
  parseClosingIssuesJson,
  parsePrQueueJson,
  queuePassCap,
  reconcilePrQueue,
  summarizeQueueOutcome,
} from './sandcastle-pr-queue.mts';

/**
 * Gap between passes. Under auto-merge a pass only makes progress once CI has re-run
 * on the branch the previous pass updated, so polling faster than this spends API
 * calls to learn nothing. A direct merge waits only for GitHub to take in the last one.
 */
export const QUEUE_PASS_INTERVAL_MS: Record<Landing['how'], number> = {
  'auto-merge': 60_000,
  direct: 15_000,
};

/** Resolves on the timer OR on abort, so a SIGINT is not stuck behind it. */
function sleep(ms: number, abortSignal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (abortSignal.aborted) {
      resolve();
      return;
    }
    const done = (): void => {
      clearTimeout(timer);
      abortSignal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    abortSignal.addEventListener('abort', done, { once: true });
  });
}

function ghRead(command: string): string | null {
  try {
    return execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    return null;
  }
}

function ghWrite(command: string): boolean {
  try {
    execSync(command, { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

/** Every open PR on the base branch from this repository, not a fork, or null
 *  when gh could not say. */
export function listOpenPrs(): QueuedPr[] | null {
  const out = ghRead(
    // changedFiles is what the empty-PR guard in decideActions reads: a PR
    // with zero of them still merges, and the merge prompt's `Closes #<ID>`
    // then auto-closes an issue nothing landed for.
    `gh pr list --state open --base ${BASE_BRANCH} --limit 100 --json number,` +
      `headRefName,state,mergeStateStatus,isDraft,isCrossRepository,autoMergeRequest,changedFiles`,
  );
  return out === null ? null : parsePrQueueJson(out);
}

/** A comment body goes in as an argument, never through a shell. */
function ghComment(issue: number, body: string): boolean {
  try {
    execFileSync('gh', ['issue', 'comment', String(issue), '--body', body], {
      stdio: 'pipe',
    });
    return true;
  } catch {
    return false;
  }
}

export function ghQueueGateway(
  branches: string[],
  abortSignal: AbortSignal,
  { how, method }: Landing = LANDING,
): QueueGateway {
  const owned = new Set(branches);
  return {
    // An aborted run reports an empty queue, which is what stops the loop:
    // reconcilePrQueue returns as soon as nothing it owns is open.
    listOwnedPrs: () =>
      abortSignal.aborted
        ? []
        : (listOpenPrs() ?? []).filter((queued) => owned.has(queued.branch)),
    // Merges the base branch into the PR's head: `strict` status checks refuse a stale branch and GitHub's
    // auto-merge will not refresh one.
    updateBranch: ({ pr }) => ghWrite(`gh pr update-branch ${pr}`),
    armAutoMerge: ({ pr }) => ghWrite(`gh pr merge ${pr} --${method} --auto`),
    merge: ({ pr }) => ghWrite(`gh pr merge ${pr} --${method}`),
    // Host-side and deterministic: merges the base into the branch in a scratch
    // worktree and pushes from the host, so pre-push gates the merge commit.
    resolveConflict: ({ branch }) => {
      // Each resolution can take a gate run; a Ctrl-C must not start another.
      if (abortSignal.aborted) return { ok: false, reason: 'run aborted', retry: true };
      const root = process.cwd();
      const outcome = resolveDirtyBranch(branch, root, hostMergeIO(root));
      return outcome.ok ? { ok: true } : outcome;
    },
    // Read only for a PR this run owns: resolveConflict is offered nothing else.
    closingIssues: (pr) => {
      const out = ghRead(`gh pr view ${pr} --json closingIssuesReferences`);
      return out === null ? null : parseClosingIssuesJson(out);
    },
    commentOnIssue: ghComment,
    waitBeforeNextPass: () => sleep(QUEUE_PASS_INTERVAL_MS[how], abortSignal),
    log: (line) => console.log(line),
  };
}

/**
 * Keep this run's PRs moving until they land. Never throws: it runs after
 * the branches are already pushed and the PRs already open, so a gh blip must
 * degrade to "left for the next run" (sandcastle-open-prs.mts), not take the run
 * down.
 */
export async function refreshQueuedPrs(
  branches: string[],
  abortSignal: AbortSignal,
  landing: Landing = LANDING,
): Promise<QueueOutcome | null> {
  if (branches.length === 0 || abortSignal.aborted) return null;
  console.log(
    `\n[pr-queue] landing ${branches.length} branch(es) on ${BASE_BRANCH} ` +
      `(${landing.how}, ${landing.method}) …`,
  );
  try {
    const outcome = await reconcilePrQueue(
      ghQueueGateway(branches, abortSignal, landing),
      queuePassCap(branches.length, landing.how),
      landing.how,
    );
    console.log(`[pr-queue] ${summarizeQueueOutcome(outcome)}`);
    return outcome;
  } catch (err) {
    console.warn(`  ⚠ pr-queue reconciliation failed: ${(err as Error).message}`);
    return null;
  }
}
