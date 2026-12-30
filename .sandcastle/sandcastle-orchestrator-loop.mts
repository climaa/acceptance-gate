// The orchestrator's run: startup preflight, then the four-phase loop.
//
//   Phase 1 (Plan):             The planner agent (PROFILES.planner) analyzes
//                               open issues, builds a dependency graph, and
//                               outputs a <plan> JSON listing unblocked
//                               issues with branch names.
//   Phase 2 (Execute + Review): For each issue, a sandbox is created via
//                               createSandbox() (see sandcastle-run-issue.mts).
//                               The implementer runs first (100 iterations).
//                               If it produces commits, build-verify then a
//                               reviewer run in the same sandbox on the same
//                               branch. Issue pipelines run serially via a
//                               sequential for…await loop — concurrent pnpm
//                               installs were observed to deadlock on pnpm
//                               10.x; the repo now pins 11.20.0 but stays
//                               serial as a precaution. Failures are caught
//                               per-issue so the rest continue.
//   Phase 3 (Merge):            A single agent (sandcastle-merge.mts) merges
//                               all completed branches into the current branch.
//
// Before the first plan, the run lands the pull requests an earlier run left open
// (sandcastle-open-prs.mts), and at its end it names its own that still are.
//
// The outer loop repeats up to MAX_ITERATIONS times so that newly unblocked
// issues are picked up after each round of merges.
//
// Everything that reaches outside the process — gh, git, Docker, the sandboxes,
// signals, the clock of `origin/main` — arrives through OrchestratorDeps, which
// main.mts fills with the real implementations. The pure decisions (plan
// screening, outcome partitioning, push-or-hold, the summaries) are imported
// directly: they are what this module composes, and they have their own tests.
// Importing this file runs nothing.

import type * as sandcastle from '@ai-hero/sandcastle';
import {
  type assertEnvOverridesValid,
  agentFor,
  effectiveProfile,
} from './sandcastle-agent-profiles.mts';
import type { assertGhAvailable, logTurboCacheStatus } from './sandcastle-config.mts';
import type { assertSandboxEnvAllowed } from './sandcastle-env-allowlist.mts';
import type { refuseWithoutDocker } from './sandcastle-docker-preflight.mts';
import type {
  commentOnIssue,
  localBranchTip,
  markIssueHeld,
  markIssueNoOp,
  probeBranchCommitsAhead,
  probeBranchDiffEmpty,
  probeIssue,
  pushBranch,
  refreshBase,
  remoteBranchTip,
} from './sandcastle-git.mts';
import { guardPhase } from './sandcastle-guard-phase.mts';
import type { ensureImageFreshness } from './sandcastle-image-freshness.mts';
import { formatUnresolvedSummary } from './sandcastle-issue-pipeline.mts';
import type { IssueRef } from './sandcastle-issue-ref.mts';
import type {
  installGracefulShutdown,
  reapExitedContainers,
} from './sandcastle-lifecycle.mts';
import {
  type hostReceiptProbe,
  type startingMain,
  mainReceiptReport,
} from './sandcastle-main-receipt.mts';
import type { runMerger } from './sandcastle-merge.mts';
import { describeOverride } from './sandcastle-model-overrides.mts';
import {
  HOLD_LABEL,
  NOOP_LABEL,
  blockedIssueComment,
  noOpIssueComment,
  openBlockers,
  parseBlockers,
  partitionOutcomes,
} from './sandcastle-noop-issues.mts';
import { landLeftoverPrs, ownPrsStillOpen } from './sandcastle-open-prs.mts';
import { parsePlanOutput, screenPlan } from './sandcastle-orchestrator.mts';
import { queuedBranchesFor } from './sandcastle-plan-eligibility.mts';
import type { listOpenPrs, refreshQueuedPrs } from './sandcastle-pr-queue-gh.mts';
import {
  type PushHold,
  formatRunSummary,
  pushOrHold,
  verifiedPush,
} from './sandcastle-push-hold.mts';
import type { recordPush } from './sandcastle-push-log.mts';
import type { runIssue } from './sandcastle-run-issue.mts';
import { headSandboxOptions } from './sandcastle-sandbox-hooks.mts';
import type { refuseStaleCheckout } from './sandcastle-stale-checkout.mts';
import type {
  collectStrandedIssues,
  verifyStrandedBranches,
} from './sandcastle-stranded-branches.mts';

/** Every effect the run has on the world, so a test can stand in for each. */
export interface OrchestratorDeps {
  baseBranch: string;
  maxIterations: number;
  /** The host checkout the run starts in (process.cwd() in production). */
  cwd: string;
  assertGhAvailable: typeof assertGhAvailable;
  logTurboCacheStatus: typeof logTurboCacheStatus;
  installGracefulShutdown: typeof installGracefulShutdown;
  assertEnvOverridesValid: typeof assertEnvOverridesValid;
  assertSandboxEnvAllowed: typeof assertSandboxEnvAllowed;
  refuseWithoutDocker: typeof refuseWithoutDocker;
  /** Refuses when `origin/<base>` holds a newer pipeline than the checkout. */
  refuseStaleCheckout: typeof refuseStaleCheckout;
  reapExitedContainers: typeof reapExitedContainers;
  ensureImageFreshness: typeof ensureImageFreshness;
  startingMain: typeof startingMain;
  hostReceiptProbe: typeof hostReceiptProbe;
  /** Fetches `origin/<base>` and fast-forwards the local base before each plan. */
  refreshBase: typeof refreshBase;
  /** sandcastle.run — the planner's one-shot sandbox. */
  run: typeof sandcastle.run;
  probeIssue: typeof probeIssue;
  probeBranchCommitsAhead: typeof probeBranchCommitsAhead;
  probeBranchDiffEmpty: typeof probeBranchDiffEmpty;
  markIssueNoOp: typeof markIssueNoOp;
  markIssueHeld: typeof markIssueHeld;
  commentOnIssue: typeof commentOnIssue;
  pushBranch: typeof pushBranch;
  /** Keeps each host push's outcome in a file. */
  recordPush: typeof recordPush;
  localBranchTip: typeof localBranchTip;
  remoteBranchTip: typeof remoteBranchTip;
  collectStrandedIssues: typeof collectStrandedIssues;
  verifyStrandedBranches: typeof verifyStrandedBranches;
  /** One query: every open PR on the base branch. */
  listOpenPrs: typeof listOpenPrs;
  /** The merge phase's queue, for the PRs an earlier run left open. */
  refreshQueuedPrs: typeof refreshQueuedPrs;
  runMerger: typeof runMerger;
  runIssue: typeof runIssue;
}

/** What one run remembers across iterations. */
interface RunState {
  deps: OrchestratorDeps;
  abortSignal: AbortSignal;
  /** Every issue set aside as no-op this run, for the run summary. */
  noOpIssueIds: Set<string>;
  /** No-ops whose NOOP_LABEL could not be added: the label cannot skip them. */
  unlabelledNoOpIds: Set<string>;
  /** Issues whose implementer stopped on an open blocker, with the blockers. */
  blockedIssues: Map<string, readonly string[]>;
  rescuedBranches: Set<string>;
  pushHolds: Map<string, PushHold>;
  /** Whether a PR of the run's own may be open: one was at the start, or a branch
   *  has reached the merger since. */
  mayHaveOpenPrs: boolean;
}

/** How an iteration hands control back to the loop: `break` or `continue`. */
type Step = 'stop' | 'next';

type PlannedIssue = ReturnType<typeof parsePlanOutput>[number];
type EligibleIssue = ReturnType<typeof screenPlan>['eligible'][number];
type IssueOutcome = PromiseSettledResult<Awaited<ReturnType<typeof runIssue>>>;

// ---------------------------------------------------------------------------
// Orchestrator startup (a partial port of an earlier single-runner variant)
// ---------------------------------------------------------------------------

function preflight(deps: OrchestratorDeps) {
  // Preconditions first, in the order importing sandcastle-config.mts used to
  // guarantee implicitly. `gh` before anything else: every host-side gh call site
  // swallows its own failure (fetchIssue -> null, branchHasOpenPr -> false), so a
  // missing binary would silently drop the sc:* model overrides and run the whole
  // batch on the expensive default rather than erroring.
  deps.assertGhAvailable();
  deps.logTurboCacheStatus();

  // Graceful shutdown. Installed here so every phase — planner, runIssue()'s
  // implementer/build-verify/reviewer, and runMerger() — threads the same
  // `abortSignal` into its sandcastle.run / sandbox.run call. The first
  // SIGINT/SIGTERM stops *starting* new sandbox work; runs already in flight
  // reject with the signal's reason but still hit their `finally { sandbox.close() }`
  // cleanup, so no container is orphaned. A second Ctrl-C force-quits (see
  // installGracefulShutdown).
  const { signal: abortSignal } = deps.installGracefulShutdown();

  // Run-wide model overrides (SC_<ROLE>_MODEL / SC_<ROLE>_EFFORT) are validated
  // here rather than at first use, so an unusable value fails before any
  // container starts instead of midway through the batch.
  deps.assertEnvOverridesValid();

  // Every key in `.sandcastle/.env` reaches every sandbox: refuse one it has no
  // business holding while there is still no sandbox to hand it to.
  deps.assertSandboxEnvAllowed();

  // Docker before anything that calls it. With the daemon stopped, the reap below
  // only warns and the image guard dies inside `docker build` with a stack trace
  // that blames the image; this refuses in one sentence and exits 1 instead.
  deps.refuseWithoutDocker();

  // An outdated pipeline before anything acts on it: the image guard below would
  // rebuild from an old Dockerfile, and the first plan's refreshBase would bring
  // the files up to date under a process that has already loaded the old ones.
  deps.refuseStaleCheckout(deps.cwd);

  // Reap `status=exited` sandbox containers stranded by a previously-killed run,
  // once at startup (mirrors the single-runner preflight). Scoped to this repo's image
  // and to exited-only so a concurrently-running `pnpm sandcastle` invocation's
  // live containers are never touched. Not run per-issue: the sandbox `finally`
  // blocks already close sandboxes, so per-attempt reaping would be redundant.
  deps.reapExitedContainers();

  // Image-freshness guard. The docker() factory reuses whatever is
  // already tagged `sandcastle:<checkout-dirname>`; editing `.sandcastle/Dockerfile`
  // (e.g. bumping the global pnpm) does NOT invalidate that tag. On 2026-07-25 a
  // stale image ran the whole batch against pnpm 11.15.1 while the repo pinned
  // 11.17.0, hard-failing every container's pnpm version check as phantom
  // per-workspace failures. Verify the running image's pnpm matches
  // package.json#packageManager and rebuild on drift (or a missing image) BEFORE
  // any agent starts; refuse to start (throw) if a rebuild can't reconcile it,
  // rather than run the batch against the wrong toolchain and report ten
  // independent "push failed" comments.
  deps.ensureImageFreshness();

  // Where `origin/main` stood before anything ran, so the run can tell at the end
  // whether it landed anything there (sandcastle-main-receipt.mts).
  const mainAtStart = deps.startingMain(deps.cwd);

  return { abortSignal, mainAtStart };
}

// ---------------------------------------------------------------------------
// Phase 1: Plan
//
// The planning agent (see PROFILES.planner) reads the open issue list,
// builds a dependency graph, and selects the issues that can be worked in
// parallel right now (i.e., no blocking dependencies on other open issues).
//
// It outputs a <plan> JSON block — we parse that to drive Phase 2.
// ---------------------------------------------------------------------------

// The planner's sandbox bind-mounts the host checkout, so it reads whatever
// `origin/<base>` and `<base>` the host last fetched. The merger arms auto-merge
// and GitHub lands the PR, so nothing on the host moves when a branch lands: on
// 2026-11-28, in two child projects, the next planner saw the merged branch
// still "2 commits ahead", its files absent, judged the next issue in a
// `Blocked by` chain still blocked, and the run exited with work left. So every
// plan starts from a fresh fetch, and the prompt names the head it read.
function baseHeadForPlanner(run: RunState): string {
  const { baseBranch, cwd } = run.deps;
  const head = run.deps.refreshBase(cwd);
  if (head !== null) return head;
  console.warn(
    `  ⚠ could not fetch origin/${baseBranch} before planning; ` +
      'the planner reads the last one this host fetched',
  );
  return `unknown (the fetch before this plan failed, so origin/${baseBranch} may be stale)`;
}

async function planPhase(run: RunState): Promise<Step | PlannedIssue[]> {
  const { abortSignal } = run;
  const baseHead = baseHeadForPlanner(run);
  const planResult = await guardPhase(
    () =>
      run.deps.run({
        // HEAD-mode: bind-mounts the host checkout, so no startup install (see
        // headSandboxOptions in sandcastle-sandbox-hooks.mts).
        ...headSandboxOptions(),
        name: 'planner',
        idleTimeoutSeconds: 600,
        signal: abortSignal,
        // One iteration is enough: the planner just needs to read and reason,
        // not write code.
        maxIterations: 1,
        // Model + effort live in PROFILES.planner — the rationale for the
        // pinned effort lives there too, so it is stated once.
        agent: agentFor('planner'),
        promptFile: './.sandcastle/agent-docs/plan-prompt.md',
        promptArgs: { BASE_HEAD: baseHead },
      }),
    () => abortSignal.aborted,
  );
  if (!planResult.ok) {
    // A graceful SIGINT during planning stops the run cleanly (exit 0); any
    // other failure records a non-zero exit and moves to the next iteration
    // rather than crashing the whole orchestrator.
    if (planResult.aborted) {
      console.log('\nShutdown requested during planning — stopping.');
      return 'stop';
    }
    console.error(`  ✗ plan phase failed: ${(planResult.error as Error).message}`);
    process.exitCode = 1;
    return 'next';
  }
  const plan = planResult.value;

  // Extract + validate the <plan>…</plan> block (parsePlanOutput wraps parsePlan,
  // the injection gate). The plan JSON is an array of issues with id/title/branch.
  return parsePlanOutput(plan.stdout);
}

function issueRefs(ids: readonly string[]): string {
  return ids.map((id) => `#${id}`).join(', ');
}

// The blockers of an issue that stopped on them earlier this run, still open.
// Read fresh each iteration: a blocker the merge phase closed frees the issue.
function stillOpenBlockers(run: RunState, id: string): string[] {
  const blockers = run.blockedIssues.get(id);
  if (blockers === undefined) return [];
  const open = openBlockers(blockers, (blocker) => {
    const probe = run.deps.probeIssue(blocker);
    return probe.kind === 'ok' ? probe.value.state : null;
  });
  if (open.length === 0) run.blockedIssues.delete(id);
  return open;
}

// Drop the planned issues still waiting on a blocker this run already saw, so a
// sandbox is not spent re-learning that the blocker is open.
function dropStillBlocked(run: RunState, planned: readonly PlannedIssue[]) {
  return planned.filter((issue) => {
    const open = stillOpenBlockers(run, issue.id);
    if (open.length === 0) return true;
    console.log(`  ⏸ #${issue.id} skipped: still blocked by ${issueRefs(open)}.`);
    return false;
  });
}

function screenPlanned(run: RunState, planned: readonly PlannedIssue[]) {
  const { probeIssue } = run.deps;

  // Fetch each planned issue's labels — the sc:* model-override carriers — from
  // `gh`. A transient failure here (auth/network/rate-limit) must NOT be read as
  // "no labels": that would silently run the issue on the expensive default.
  // Fail loud, the same stance assertGhAvailable takes at startup. An absent
  // issue (gone between plan and now) legitimately has no labels.
  const labelledPlan = dropStillBlocked(run, planned).map((issue) => {
    const issueProbe = probeIssue(issue.id);
    if (issueProbe.kind === 'error') {
      throw new Error(
        `gh issue view ${issue.id} failed while resolving model-override labels ` +
          `(refusing to run it on default models): ${issueProbe.stderr.trim()}`,
      );
    }
    return { issue, labels: issueProbe.kind === 'ok' ? issueProbe.value.labels : [] };
  });

  // Screen the plan BEFORE any sandbox is created: drop issues already marked
  // no-op (a mechanism that stops a run burning MAX_ITERATIONS on one issue must
  // not depend on the agent obeying its prompt) and collect invalid sc:* labels
  // (a typo must never silently fall back to the expensive default). Pure —
  // sandcastle-orchestrator.mts. NOOP_LABEL, read fresh above, is the record:
  // a label a human removed mid-run frees the issue without a relaunch. Only a
  // no-op whose label could not be added is skipped from memory.
  const {
    eligible: issues,
    newlyNoOp,
    held,
    overrideErrors,
  } = screenPlan(labelledPlan, run.unlabelledNoOpIds, new Set(run.pushHolds.keys()));
  for (const issue of issues) run.noOpIssueIds.delete(issue.id);
  for (const id of newlyNoOp) {
    run.noOpIssueIds.add(id);
    console.log(
      `  ⏭ #${id} skipped: an earlier run produced no changes (${NOOP_LABEL}). ` +
        `Remove the label to queue it again.`,
    );
  }
  for (const id of held) {
    console.log(`  ⏸ #${id} skipped: on hold (${HOLD_LABEL}).`);
  }
  if (overrideErrors.length > 0) {
    throw new Error(
      `Invalid Sandcastle model-override label(s):\n${overrideErrors.join('\n')}`,
    );
  }
  return issues;
}

// The host push that publishes a branch: the pre-push gate runs here, where
// Chromium and the gate's binaries exist, not in the merger's container. A
// failure is non-fatal so one refused branch doesn't block the rest, and it
// holds the issue — comment, HOLD_LABEL, out of this run — instead of handing
// the branch to a merger whose push would meet the same gate. A push counts
// only when origin then holds the local tip (verifiedPush). Returns the refs
// that reached origin.
async function pushFromHost<T extends IssueRef>(
  run: RunState,
  refs: readonly T[],
  iteration: number,
) {
  const { pushBranch, recordPush, localBranchTip, remoteBranchTip, markIssueHeld } =
    run.deps;
  const published = await pushOrHold(
    refs,
    {
      push: async (branch) => {
        console.log(`[ci-trigger] pushing ${branch} to origin from host`);
        const result = await verifiedPush(branch, {
          push: pushBranch,
          localTip: localBranchTip,
          remoteTip: remoteBranchTip,
        });
        recordPush(branch, result);
        return result;
      },
      hold: markIssueHeld,
    },
    { iteration, holds: run.pushHolds },
  );
  // A held branch is ahead of base with no PR — the rescue's shape. HOLD_LABEL
  // keeps the rescue off it; this still does when the label add failed.
  for (const hold of run.pushHolds.values()) run.rescuedBranches.add(hold.branch);
  if (published.length > 0) run.mayHaveOpenPrs = true;
  return published;
}

// Nothing eligible — either the planner found no unblocked work, or every
// issue it proposed is already marked no-op or on hold. Prior runs may still
// have left branches with commits ahead of main and no PR (e.g. previous
// reviewer crashed mid-pipeline). Rescue them directly into the merge phase before
// exiting, otherwise the orchestrator declares done with stranded work.
async function rescueStrandedOnly(
  run: RunState,
  plannedCount: number,
  iteration: number,
): Promise<Step> {
  const { abortSignal, rescuedBranches } = run;
  const { collectStrandedIssues, verifyStrandedBranches, runMerger } = run.deps;
  const stranded = collectStrandedIssues(rescuedBranches, iteration);
  if (stranded.length === 0) {
    console.log(
      plannedCount > 0
        ? 'Every planned issue is already marked no-op or on hold, or still blocked. Exiting.'
        : 'No unblocked issues to work on. Exiting.',
    );
    return 'stop';
  }
  console.log(
    `\nNo unblocked issues in plan, but found ${stranded.length} stranded branch(es) to rescue:`,
  );
  for (const s of stranded) {
    console.log(`  ${s.branch} (#${s.id})`);
    rescuedBranches.add(s.branch);
  }
  // A crashed prior run is exactly the case where the branch's build state is
  // unknown — build-verify each rescued branch before merging (build-gate hardening).
  const verifiedResult = await guardPhase(
    () => verifyStrandedBranches(stranded, abortSignal),
    () => abortSignal.aborted,
  );
  if (!verifiedResult.ok) {
    if (verifiedResult.aborted) return 'stop';
    console.error(
      `  ✗ stranded-rescue phase failed: ${(verifiedResult.error as Error).message}`,
    );
    process.exitCode = 1;
    return 'next';
  }
  const verified = verifiedResult.value;
  if (verified.length === 0) {
    console.log('No rescued branches passed build-verify. Exiting.');
    return 'stop';
  }
  // A rescued branch gets the same host push the planned path makes before
  // its merge: the merger never pushes, so nothing else publishes it. A refused
  // one is held, not merged.
  const published = await pushFromHost(run, verified, iteration);
  if (published.length === 0) {
    console.log('No rescued branch passed its host push. Nothing to merge.');
    return 'next';
  }
  const mergeResult = await guardPhase(
    () => runMerger(published, abortSignal),
    () => abortSignal.aborted,
  );
  if (!mergeResult.ok) {
    if (mergeResult.aborted) return 'stop';
    console.error(`  ✗ merge phase failed: ${(mergeResult.error as Error).message}`);
    process.exitCode = 1;
    return 'next';
  }
  console.log('\nStranded branches merged.');
  return 'next';
}

function logPlanned(issues: readonly EligibleIssue[]) {
  console.log(
    `Planning complete. ${issues.length} issue(s) to run serially ` +
      '(concurrent sandbox `pnpm install` was observed to deadlock on pnpm 10.x; ' +
      'repo now pins 11.20.0, kept serial as a precaution — ' +
      'see sandcastle-run-issue.mts for context):',
  );
  for (const issue of issues) {
    // Name the effective model whenever it differs from the pinned default, so
    // the run log is the record of what each issue actually cost.
    const overridden = (['implementer', 'reviewer'] as const)
      .map((role) =>
        describeOverride(
          role,
          effectiveProfile(role),
          effectiveProfile(role, issue.overrides?.[role]),
        ),
      )
      .filter((d): d is string => d !== null);
    const suffix = overridden.length > 0 ? `  [${overridden.join(' ')}]` : '';
    console.log(`  ${issue.id}: ${issue.title} → ${issue.branch}${suffix}`);
  }
}

// ---------------------------------------------------------------------------
// Phase 2: Execute + Review — see sandcastle-run-issue.mts for the per-issue
// pipeline. Issues run serially: concurrent `pnpm install` in parallel
// sandboxes was observed to deadlock on pnpm 10.x (multiple containers
// stalled in epoll_wait with zero filesystem progress past the first
// second). The repo now pins 11.20.0, but execution stays serial as a
// precaution. One failing pipeline still doesn't stop the rest — failures
// are caught and recorded so later issues continue.
// ---------------------------------------------------------------------------

async function executeIssues(run: RunState, issues: readonly EligibleIssue[]) {
  const { abortSignal } = run;
  const { runIssue } = run.deps;
  const settled: IssueOutcome[] = [];
  for (const issue of issues) {
    // Graceful shutdown: stop picking up the next issue once an
    // abort is requested. The current issue (if any) already finished its
    // `finally { sandbox.close() }` before we got here; remaining issues are
    // simply not started, so their branches stay untouched rather than
    // half-implemented. runIssue() also self-guards via throwIfAborted().
    if (abortSignal.aborted) {
      console.log('  Shutdown requested — skipping remaining issues this iteration.');
      break;
    }
    try {
      settled.push({
        status: 'fulfilled',
        value: await runIssue(issue, abortSignal),
      });
    } catch (reason) {
      settled.push({ status: 'rejected', reason });
    }
  }

  // Log any agents that threw (network error, sandbox crash, etc.).
  for (const [i, outcome] of settled.entries()) {
    if (outcome.status === 'rejected') {
      console.error(
        `  ✗ ${issues[i]!.id} (${issues[i]!.branch}) failed: ${outcome.reason}`,
      );
    }
  }
  return settled;
}

// Split this iteration's results into work to land, issues that produced
// nothing, and pipelines that threw. The classification rules and the
// reasoning behind them live in sandcastle-noop-issues.mts.
function classifyOutcomes(
  run: RunState,
  issues: readonly EligibleIssue[],
  settled: readonly IssueOutcome[],
) {
  const { probeBranchCommitsAhead, probeBranchDiffEmpty } = run.deps;
  return partitionOutcomes(
    settled.map((outcome, i) => {
      const issue = issues[i]!;
      // Branch-vs-base rather than just this run's commits, so an idempotent
      // re-run of already-committed work still reaches the merge phase instead
      // of looping forever.
      const ahead = probeBranchCommitsAhead(issue.branch);
      if (ahead.kind === 'error') {
        // A transient git error here is the worst F9 case: read as branchAhead
        // = false it would file a real run as a no-op and durably label the
        // issue. File it as failed instead — not merged, not marked, re-examined
        // next iteration.
        console.error(
          `  ✗ ${issue.id} (${issue.branch}): could not verify commits ahead — ` +
            `treating as failed: ${ahead.stderr.trim()}`,
        );
        return {
          issue,
          status: 'rejected' as const,
          commitCount: 0,
          branchAhead: false,
          diffEmpty: false,
        };
      }
      // Commits can exist and still net to nothing — an implementer that tried
      // an approach and reverted it leaves a branch ahead of base with nothing
      // to land. Only a definite answer retires the issue: an errored or absent
      // probe reads as "has content", never as "empty".
      const diff = probeBranchDiffEmpty(issue.branch);
      const stdout = outcome.status === 'fulfilled' ? (outcome.value.stdout ?? '') : '';
      return {
        issue,
        status: outcome.status,
        blockedBy: parseBlockers(stdout, issue.id),
        commitCount: outcome.status === 'fulfilled' ? outcome.value.commits.length : 0,
        // absent (no branch yet) → false, exactly as the old sentinel did.
        branchAhead: ahead.kind === 'ok' ? ahead.value : false,
        diffEmpty: diff.kind === 'ok' && diff.value,
      };
    }),
  );
}

type Partition = ReturnType<typeof classifyOutcomes>;

// Mark the no-ops. Without this the issue stays open and unremarkable, the
// next iteration's planner proposes it again, and the run spends a fresh
// sandbox on it every iteration up to MAX_ITERATIONS — the whole reason this
// path exists. Deliberately a comment plus a label, never a close: "nothing
// to do" can also mean the agent misread the task.
function markNoOps(
  run: RunState,
  noOpThisIteration: Partition['noop'],
  iteration: number,
) {
  const { markIssueNoOp } = run.deps;
  for (const { issue, reason } of noOpThisIteration) {
    run.noOpIssueIds.add(issue.id);
    const { commented, labeled } = markIssueNoOp(
      issue.id,
      noOpIssueComment({ id: issue.id, branch: issue.branch, iteration, reason }),
    );
    if (!labeled) run.unlabelledNoOpIds.add(issue.id);
    const finding =
      reason === 'empty-diff'
        ? 'committed work that nets to an empty diff'
        : 'produced no changes';
    console.log(
      `  ⊘ #${issue.id} ${finding} — left open, excluded from re-planning ` +
        `(comment ${commented ? 'posted' : 'FAILED'}, ${NOOP_LABEL} ${labeled ? 'added' : 'FAILED'}).`,
    );
  }
}

// Comment on the issues that stopped on an open blocker. No label, and no
// exclusion beyond the blocker itself: once it closes, the issue runs again,
// this run or the next (stillOpenBlockers).
function markBlocked(run: RunState, blocked: Partition['blocked'], iteration: number) {
  for (const { issue, blockers } of blocked) {
    run.blockedIssues.set(issue.id, blockers);
    const commented = run.deps.commentOnIssue(
      issue.id,
      blockedIssueComment({ branch: issue.branch, iteration, blockers }),
    );
    console.log(
      `  ⏸ #${issue.id} blocked by ${issueRefs(blockers)} — ` +
        `left open and eligible, no label (comment ${commented ? 'posted' : 'FAILED'}).`,
    );
  }
}

// Rescue: sandcastle/* branches that are ahead of base but weren't part
// of this iteration's plan (the planner skips already-implemented ones
// on the assumption the merger will land them — see
// .sandcastle/agent-docs/plan-prompt.md).
// If a previous iteration's merge phase crashed or was interrupted,
// such branches would otherwise be stranded forever. Returns 'stop' only when
// a shutdown arrived during the rescue.
async function rescueStranded(
  run: RunState,
  completedIssues: IssueRef[],
  queuedBranches: ReturnType<typeof queuedBranchesFor>,
  iteration: number,
): Promise<Step> {
  const { abortSignal, rescuedBranches } = run;
  const { collectStrandedIssues, verifyStrandedBranches } = run.deps;
  const stranded = collectStrandedIssues(
    new Set([...queuedBranches, ...rescuedBranches]),
    iteration,
  );
  if (stranded.length === 0) return 'next';
  console.log(
    `\nFound ${stranded.length} stranded branch(es) ahead of ${run.deps.baseBranch} not in this iteration's plan:`,
  );
  for (const s of stranded) {
    console.log(`  ${s.branch} (#${s.id})`);
    rescuedBranches.add(s.branch);
  }
  // Build-verify rescued branches before merging — a crashed prior run is
  // exactly when the branch's build state is unknown (build-gate hardening). Failing
  // branches are logged and skipped, staying stranded for human attention.
  const rescueResult = await guardPhase(
    () => verifyStrandedBranches(stranded, abortSignal),
    () => abortSignal.aborted,
  );
  if (rescueResult.ok) {
    completedIssues.push(...rescueResult.value);
  } else if (rescueResult.aborted) {
    return 'stop';
  } else {
    // Non-fatal: the rescue is additive. Record the failure but still merge
    // the branches this iteration already completed.
    console.error(
      `  ✗ stranded-rescue phase failed: ${(rescueResult.error as Error).message}`,
    );
    process.exitCode = 1;
  }
  return 'next';
}

async function executeAndMerge(
  run: RunState,
  issues: readonly EligibleIssue[],
  iteration: number,
): Promise<Step> {
  const settled = await executeIssues(run, issues);

  // Issues past the loop's abort-break above never got a `settled` entry at
  // all — the one way a planned issue can otherwise vanish with no log line.
  const notAttempted = issues.slice(settled.length);

  const {
    completed: completedIssues,
    noop: noOpThisIteration,
    blocked,
    failed,
  } = classifyOutcomes(run, issues, settled);
  const failedBranches = failed.map((issue) => issue.branch);

  // The end-of-iteration safety net: name every planned issue that did not
  // produce a merged result, whether its pipeline threw after retries were
  // exhausted or it was never attempted (abort mid-iteration). Cheap enough
  // to catch a failure mode the retry logic above doesn't.
  const unresolvedSummary = formatUnresolvedSummary([
    ...failed.map((issue) => ({
      id: issue.id,
      branch: issue.branch,
      reason: 'pipeline failed',
    })),
    ...notAttempted.map((issue) => ({
      id: issue.id,
      branch: issue.branch,
      reason: 'not attempted (shutdown requested)',
    })),
  ]);
  if (unresolvedSummary) {
    console.warn(unresolvedSummary);
  }

  // A pipeline that threw is a failed run: record a non-zero exit so a scripted
  // or CI invocation can detect it, even though the surviving issues still
  // build, push, and merge normally this iteration. `failed` is partitionOutcomes'
  // already-classified bucket of thrown pipelines, so this reuses the tested
  // rule rather than re-deriving "what counts as failed". A no-op (⊘) or a
  // host-push warning (⚠) is degraded-but-ok and deliberately stays a warning.
  if (failed.length > 0) {
    process.exitCode = 1;
  }

  markNoOps(run, noOpThisIteration, iteration);
  markBlocked(run, blocked, iteration);

  // `failedBranches` is listed here to EXCLUDE it from the stranded rescue: a
  // just-failed pipeline's branch is ahead of base with no PR, so it would
  // otherwise re-enter the rescue and merge in the same run it failed, making
  // the build gate advisory-only (build-gate hardening).
  const queuedBranches = queuedBranchesFor(
    completedIssues.map((i) => i.branch),
    failedBranches,
  );
  if (
    (await rescueStranded(run, completedIssues, queuedBranches, iteration)) === 'stop'
  ) {
    return 'stop';
  }

  return mergeCompleted(run, completedIssues, iteration);
}

async function mergeCompleted(
  run: RunState,
  completedIssues: readonly IssueRef[],
  iteration: number,
): Promise<Step> {
  const { abortSignal } = run;
  const { runMerger } = run.deps;
  const completedBranches = completedIssues.map((i) => i.branch);

  console.log(
    `\nExecution complete. ${completedBranches.length} branch(es) with commits:`,
  );
  for (const branch of completedBranches) {
    console.log(`  ${branch}`);
  }

  if (completedBranches.length === 0) {
    // All agents ran but none made commits — nothing to merge this cycle.
    console.log('No commits produced. Nothing to merge.');
    return 'next';
  }

  // -------------------------------------------------------------------------
  // Trigger CI from the host before opening PRs.
  //
  // The implementer/reviewer run in worktree-mode sandboxes: the agent's
  // commits sync back to the host branch (syncOut), but nothing on that path
  // pushes the branch to GitHub. The merger then runs in a HEAD-mode sandbox
  // that bind-mounts this same host checkout (sandcastle-sandbox-hooks.mts).
  // If the branch has never reached GitHub by the time the merger opens its
  // PR, that PR lands with no required checks and sits BLOCKED forever under
  // the strict, no-bypass branch ruleset — auto-merge can never complete.
  //
  // Pushing each branch to GitHub from the HOST (real `origin`, classic PAT)
  // triggers Actions. Doing it here, before runMerger, means the PR is
  // opened on a branch whose required checks are already running, so auto-merge
  // lands it without any manual nudge. The commits are already on the host
  // branch via syncOut, so this is a normal push — see pushFromHost. A branch
  // the push refuses is held and kept from the merger.
  // -------------------------------------------------------------------------
  const publishedIssues = await pushFromHost(run, completedIssues, iteration);
  if (publishedIssues.length === 0) {
    console.log('No branch passed its host push. Nothing to merge.');
    return 'next';
  }

  // -------------------------------------------------------------------------
  // Phase 3: Merge — see sandcastle-merge.mts. GitHub handles ordering via
  // PRs; no local merge into main.
  // -------------------------------------------------------------------------
  const mergeResult = await guardPhase(
    () => runMerger(publishedIssues, abortSignal),
    () => abortSignal.aborted,
  );
  if (!mergeResult.ok) {
    if (mergeResult.aborted) return 'stop';
    // F7: the host push above already published every completed branch. A
    // merger throw must NOT kill the process here — that would leave branches
    // on origin with no PRs. Record a non-zero exit and continue; next
    // iteration's stranded-branch rescue re-verifies and merges them.
    console.error(`  ✗ merge phase failed: ${(mergeResult.error as Error).message}`);
    console.error(
      "    Completed branches were pushed to origin; next iteration's " +
        'stranded-branch rescue will re-verify and merge them.',
    );
    process.exitCode = 1;
    return 'next';
  }

  console.log('\nBranches merged.');
  return 'next';
}

async function runIteration(run: RunState, iteration: number): Promise<Step> {
  const planned = await planPhase(run);
  if (planned === 'stop' || planned === 'next') return planned;

  const issues = screenPlanned(run, planned);
  if (issues.length === 0) return rescueStrandedOnly(run, planned.length, iteration);

  logPlanned(issues);
  return executeAndMerge(run, issues, iteration);
}

// The run's own PRs still open as it ends. Each is finished work that did not
// land, so it is a failed exit: a caller that reads only the exit code must not
// take the backlog for done. A failed listing is one too, for the same reason.
function openPrsAtEnd(run: RunState) {
  if (!run.mayHaveOpenPrs) return {};
  const left = ownPrsStillOpen(run.deps);
  if (left === null) {
    console.warn('  ⚠ could not list the open pull requests; some may not have landed');
    process.exitCode = 1;
    return {};
  }
  if (left.open.length > 0) process.exitCode = 1;
  return { openPrs: left.open, pausedPrs: left.paused };
}

/**
 * The whole orchestrator run: preflight, the PRs an earlier run left open, then
 * up to `maxIterations` rounds of plan → execute → merge, then the run summary. A
 * failed phase, or a PR of the run's own still open at the end, sets
 * `process.exitCode = 1` and the loop goes on; an invalid override label or an
 * unreadable issue throws, exactly as the top-level script always did.
 */
export async function runOrchestrator(deps: OrchestratorDeps): Promise<void> {
  const { abortSignal, mainAtStart } = preflight(deps);

  // Ids of issues this run has already found nothing to do on. Run-scoped on
  // purpose: declared inside the loop it would reset every iteration, which is
  // exactly the bug — the planner keeps proposing a no-op issue and each
  // iteration spends a sandbox on it. The durable half of the mark is NOOP_LABEL
  // on the issue itself; this set is what still works when `gh` is unavailable.
  const noOpIssueIds = new Set<string>();
  // The no-ops whose label could not be added. Without the label nothing else
  // keeps them out of the next plan, so this run remembers them.
  const unlabelledNoOpIds = new Set<string>();
  // Issues stopped by an open `Blocked by`, with their blockers: skipped only
  // while a blocker reads OPEN, never labelled.
  const blockedIssues = new Map<string, readonly string[]>();

  // Branches this run has already sent through the stranded-branch rescue. Also
  // run-scoped, for the same reason: a rescued branch whose push was refused is
  // still ahead of base with no PR next iteration, so without this the rescue
  // picks it up again, the merger fails the same push and comments again, and the
  // run spends every remaining iteration on it (one issue collected 64
  // comments; two more were re-rescued on 23 Oct 2026). Whatever stopped the
  // push once will stop it again within one run; a person resolves it, and the
  // next run tries again.
  const rescuedBranches = new Set<string>();

  // Issues held this run because their branch's host push failed, by id. Run-scoped
  // like the two sets above: the planner would otherwise dispatch the issue again
  // next iteration, from scratch, on top of a branch that already holds the work.
  // HOLD_LABEL on the issue is the durable half (sandcastle-push-hold.mts).
  const pushHolds = new Map<string, PushHold>();

  const run: RunState = {
    deps,
    abortSignal,
    noOpIssueIds,
    unlabelledNoOpIds,
    blockedIssues,
    rescuedBranches,
    pushHolds,
    mayHaveOpenPrs: await landLeftoverPrs(deps, abortSignal),
  };

  for (let iteration = 1; iteration <= deps.maxIterations; iteration++) {
    // Graceful shutdown: a SIGINT/SIGTERM between iterations stops
    // the orchestrator from starting a fresh Plan→Execute→Merge cycle. Work
    // already in flight in the previous iteration ran its own cleanup before
    // control returned here.
    if (abortSignal.aborted) {
      console.log('\nShutdown requested — stopping before the next iteration.');
      break;
    }
    console.log(`\n=== Iteration ${iteration}/${deps.maxIterations} ===\n`);
    if ((await runIteration(run, iteration)) === 'stop') break;
  }

  // What the run set aside, each under its reason, so neither kind is read as
  // the other: a no-op is waiting on a decision, a held push on a fix, an open
  // pull request on its landing.
  const runSummary = formatRunSummary({
    noOpIds: noOpIssueIds,
    holds: pushHolds.values(),
    ...openPrsAtEnd(run),
  });
  if (runSummary !== null) console.log(runSummary);

  console.log('\nAll done.');

  // Last line, and only when `main` moved: whether its tree has a receipt. It
  // reports; it never runs the gate.
  const mainReceipt = mainReceiptReport(mainAtStart, deps.hostReceiptProbe(deps.cwd));
  if (mainReceipt !== null) console.log(`\n${mainReceipt}`);
}
