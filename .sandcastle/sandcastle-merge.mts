// Phase 3: Merge — a single agent opens a PR per completed branch, lands each the
// way the repository does (LANDING, project.mts), then closes (or comments on)
// issues.
import { readFileSync } from 'node:fs';
import * as sandcastle from '@ai-hero/sandcastle';
import { LANDING } from './project.mts';
import { BASE_BRANCH } from './sandcastle-config.mts';
import { headSandboxOptions } from './sandcastle-sandbox-hooks.mts';
import { agentFor } from './sandcastle-agent-profiles.mts';
import { formatBranchLine } from './sandcastle-merge-branch-line.mts';
import type { Landing } from './sandcastle-pr-queue.mts';
import { refreshQueuedPrs } from './sandcastle-pr-queue-gh.mts';
import { type IssueRef, currentBranch, restoreHostBranch } from './sandcastle-git.mts';

/**
 * Steps 3 and 4 of the merge prompt: one text per way of landing, because a merger
 * given both would have to work out which one it is in. The merge flag is the only
 * thing that differs within one.
 */
export function landSteps({ how, method }: Landing = LANDING): string {
  const file = new URL(`./agent-docs/land-${how}.md`, import.meta.url);
  return readFileSync(file, 'utf8').trim().replaceAll('<MERGE_FLAG>', `--${method}`);
}

// Called both from the empty-plan rescue path and from the end-of-iteration
// merge phase, so the prompt args are uniform.
//
// idleTimeoutSeconds: 1800 — the auto-merge poll loop runs 30 s × 40 = 20 min
// max; the SDK's default 600 s idle timer kills the run mid-poll if no output
// is emitted between iterations (a mid-run crash fix from production).
export async function runMerger(
  branches: IssueRef[],
  abortSignal: AbortSignal,
): Promise<void> {
  // Captured BEFORE the run and restored in `finally`, so an abort, a crash or
  // a timeout cannot strand the host checkout on a feature branch either.
  const startingBranch = currentBranch() ?? BASE_BRANCH;
  try {
    await sandcastle.run({
      // HEAD-mode: bind-mounts the host checkout, so no startup install (see
      // headSandboxOptions in sandcastle-sandbox-hooks.mts). merge-prompt.md
      // already forbids the AGENT a bare install here; this holds the
      // orchestrator to the same rule.
      ...headSandboxOptions(),
      name: 'merger',
      maxIterations: 1,
      completionSignal: '<promise>COMPLETE</promise>',
      idleTimeoutSeconds: 1800,
      signal: abortSignal,
      agent: agentFor('merger'),
      promptFile: './.sandcastle/agent-docs/merge-prompt.md',
      promptArgs: {
        BRANCHES_WITH_ISSUES: branches.map(formatBranchLine).join('\n'),
        LAND_STEPS: landSteps(),
      },
    });

    // Whatever the merger did not get to land. Under strict protection each merge
    // staled every sibling PR, and GitHub's auto-merge never updates a stale branch,
    // so without this the queue deadlocks at one merge per iteration; where PRs are
    // merged directly it retries the ones gh refused. Runs here,
    // after the agent, because it needs the PRs to exist — and host-side,
    // because a bounded retry loop is not something to leave to a prompt.
    await refreshQueuedPrs(
      branches.map((issue) => issue.branch),
      abortSignal,
    );
  } finally {
    restoreHostBranch(startingBranch);
  }
}
