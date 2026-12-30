// Landing this run's PRs, whichever of two ways the repository lands them.
//
// Under strict branch protection `main` requires branches to be up to date before merging
// (`required_status_checks.strict: true`). GitHub's auto-merge waits for
// checks but never updates a stale branch, so the moment one PR of a batch
// merges, every sibling flips to BEHIND and stops — permanently. A dispatch
// that opened twenty-six PRs merged one per iteration and stranded the rest
// until an external loop started calling `gh pr update-branch`.
//
// A private repository on a plan without rulesets has neither: auto-merge is off,
// so an armed request is lost in silence, and no check runs that a merge could wait
// for, since the gate ran before the branch reached GitHub. There the loop merges.
//
// The rules live here, apart from the `gh` wiring in
// sandcastle-pr-queue-gh.mts, for the reason sandcastle-worktree-safety.mts
// and sandcastle-git-parse.mts already established: a decision that writes to
// GitHub should be testable against fabricated states, without a round-trip.
// Imports nothing on purpose: resolving a conflict is the gateway's IO.

/** How a repository's PRs reach the base branch (`LANDING`, project.mts). */
export type Landing = {
  how: 'auto-merge' | 'direct';
  method: 'squash' | 'merge';
};

/**
 * GitHub's `mergeStateStatus` enum. Anything outside it — the enum can grow —
 * is normalised to `UNKNOWN`, which is the state this module never acts on.
 */
type PrMergeState =
  | 'BEHIND'
  | 'BLOCKED'
  | 'CLEAN'
  | 'DIRTY'
  | 'DRAFT'
  | 'HAS_HOOKS'
  | 'UNKNOWN'
  | 'UNSTABLE';

const MERGE_STATES: readonly string[] = [
  'BEHIND',
  'BLOCKED',
  'CLEAN',
  'DIRTY',
  'DRAFT',
  'HAS_HOOKS',
  'UNKNOWN',
  'UNSTABLE',
];

export type QueuedPr = {
  number: number;
  /** Head branch — how a PR is matched back to the run that owns it. */
  branch: string;
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  mergeStateStatus: string;
  /** Read apart from `mergeStateStatus`: a draft that conflicts reads DIRTY. */
  isDraft: boolean;
  /** Whether auto-merge is currently armed on the PR. */
  autoMergeEnabled: boolean;
  /**
   * Files this PR changes, or `null` when gh did not report it.
   *
   * Zero is the shape this module refuses to help along: a PR that changes
   * nothing still merges, and the `Closes #<ID>` line every merge-prompt body
   * carries then auto-closes an issue nobody resolved.
   */
  changedFiles: number | null;
};

export type QueueActionKind =
  | 'update-branch'
  | 'arm-auto-merge'
  | 'merge'
  | 'resolve-conflict'
  | 'needs-human'
  | 'wait';

export type QueueAction = {
  kind: QueueActionKind;
  pr: number;
  branch: string;
  /** Why, in one clause, for the run log. */
  reason: string;
};

/** Does this action write to GitHub? `needs-human` and `wait` never do. */
export function isWriteAction(action: QueueAction): boolean {
  return action.kind !== 'needs-human' && action.kind !== 'wait';
}

function normalizeMergeState(raw: string): PrMergeState {
  const upper = raw?.trim().toUpperCase() ?? '';
  return (MERGE_STATES.includes(upper) ? upper : 'UNKNOWN') as PrMergeState;
}

/** The step that moves a mergeable PR on under auto-merge. */
function autoMergeActions(queued: QueuedPr, status: PrMergeState): QueueAction[] {
  const { number: pr, branch } = queued;
  const actions: QueueAction[] = [];
  if (status === 'BEHIND') {
    actions.push({
      kind: 'update-branch',
      pr,
      branch,
      reason: 'behind the base branch, which strict protection will not merge',
    });
  }
  if (!queued.autoMergeEnabled) {
    actions.push({
      kind: 'arm-auto-merge',
      pr,
      branch,
      reason: 'auto-merge is not armed',
    });
  }
  if (actions.length === 0) {
    actions.push({ kind: 'wait', pr, branch, reason: `waiting on checks (${status})` });
  }
  return actions;
}

/**
 * The same for a repository that merges directly. Every state but UNKNOWN merges,
 * BEHIND and BLOCKED included: nothing requires an up-to-date branch and no check
 * could change the answer. UNKNOWN waits, because GitHub computes mergeability after
 * the fact and a merge asked of a PR it has not looked at yet is the one that is lost.
 */
function directActions(queued: QueuedPr, status: PrMergeState): QueueAction[] {
  const { number: pr, branch } = queued;
  return status === 'UNKNOWN'
    ? [{ kind: 'wait', pr, branch, reason: 'GitHub has not computed mergeability yet' }]
    : [{ kind: 'merge', pr, branch, reason: `mergeable (${status})` }];
}

/**
 * What to do about one PR this pass.
 *
 * Under auto-merge three states earn a write: BEHIND (strict protection will not update it for
 * us), a lost auto-merge arming, and DIRTY, once. A DIRTY PR is handed to the
 * additive-file resolver (sandcastle-additive-merge.mts), which settles only a
 * conflict where both sides added lines to CHANGELOG.md and refuses the rest.
 * General auto-resolution is what shipped a nested `@media` block in a previous
 * incident, which is why that resolver is so narrow. A PR it refused is in
 * `unresolvable` from then on, and is reported and left. DRAFT likewise: arming
 * auto-merge on a draft fails, so a repeating failed write would be the only
 * result. Everything else is CI doing its job — wait and look again next pass.
 * Where a repository merges directly, `directActions` says what earns one.
 *
 * A PR that changes no files is checked FIRST, ahead of every merge state.
 * This loop cannot open a PR and cannot close an issue, so it is not where an
 * empty-diff PR with an auto-closing `Closes #<ID>` comes from — merge-prompt.md
 * Step 1b is what stops that. But arming auto-merge on one is the last push that
 * outcome needs, and updating its branch is what makes it mergeable at all, so
 * neither write happens here either. Withholding the writes is the whole guard:
 * disarming an existing arming is deliberately NOT done, because GitHub computes
 * a PR's diff stats asynchronously and a freshly-opened PR can briefly report
 * zero. A withheld write costs one pass and self-heals; a disarm would take down
 * a legitimate PR on a transient reading.
 */
export function decideActions(
  queued: QueuedPr,
  unresolvable: ReadonlySet<number> = new Set(),
  how: Landing['how'] = 'auto-merge',
): QueueAction[] {
  if (queued.state !== 'OPEN') return [];
  const { number: pr, branch, changedFiles } = queued;

  // `null` (gh did not report a count) lands here too. "Has content" is the one
  // guess that can let the bad merge through, so an unreadable count is
  // reported rather than assumed away — the same fail-closed stance
  // worktreeDirtiness takes on a checkout it cannot inspect.
  if (changedFiles === null || changedFiles === 0) {
    const reason =
      changedFiles === 0
        ? 'PR changes no files — merging it would auto-close its issue with nothing landed'
        : 'gh did not report a changed-file count — cannot confirm the PR changes anything';
    return [{ kind: 'needs-human', pr, branch, reason }];
  }

  const status = normalizeMergeState(queued.mergeStateStatus);
  if (status === 'DIRTY') {
    return [
      unresolvable.has(pr)
        ? {
            kind: 'needs-human',
            pr,
            branch,
            reason: 'merge conflict the queue does not resolve',
          }
        : {
            kind: 'resolve-conflict',
            pr,
            branch,
            reason: 'merge conflict — trying the additive-file resolver',
          },
    ];
  }
  if (status === 'DRAFT') {
    return [
      { kind: 'needs-human', pr, branch, reason: 'PR is a draft — cannot be merged' },
    ];
  }

  return how === 'direct'
    ? directActions(queued, status)
    : autoMergeActions(queued, status);
}

/**
 * Every action this pass, in PR order. `stalled` holds the PRs that sat still
 * past HOLD_PASSES this run: they no longer hold a conflict for their landing.
 */
export function planPass(
  prs: QueuedPr[],
  unresolvable: ReadonlySet<number> = new Set(),
  how: Landing['how'] = 'auto-merge',
  stalled: ReadonlySet<number> = new Set(),
): QueueAction[] {
  const planned = prs.map((queued) => ({
    queued,
    actions: decideActions(queued, unresolvable, how),
  }));
  const holder = planned.find(
    ({ queued, actions }) =>
      !stalled.has(queued.number) && isAboutToLand(queued, actions, how),
  );
  return oneResolutionPerPass(
    planned.flatMap(({ actions }) => actions),
    holder?.queued.number,
    stalled,
  );
}

/** The kinds an armed PR on its way to landing under auto-merge is given. */
const LANDING_KINDS: readonly QueueActionKind[] = [
  'update-branch',
  'arm-auto-merge',
  'wait',
];

/**
 * Will this PR reach the base branch soon, making a sibling's resolution stale?
 * Where a repository merges directly, when this pass merges it. Under auto-merge,
 * when it is armed and on its way: not DIRTY, a draft or a person's, all of which
 * decideActions answers with something else.
 */
function isAboutToLand(
  queued: QueuedPr,
  actions: QueueAction[],
  how: Landing['how'],
): boolean {
  if (how === 'direct') return actions.some((action) => action.kind === 'merge');
  return (
    queued.autoMergeEnabled &&
    actions.length > 0 &&
    actions.every((action) => LANDING_KINDS.includes(action.kind))
  );
}

/**
 * Only the first DIRTY PR goes to the resolver in one pass; the rest wait.
 * Resolving them all against the same `main` costs a gate run each, and the
 * first one to land makes every sibling conflict again, so the others are better
 * resolved once it has landed. For the same reason none goes while a sibling is
 * about to land: its landing would make the resolved PR conflict again at once.
 * A stalled PR's conflict comes last, so a PR whose check stays red is not
 * resolved again ahead of the siblings that can land.
 */
function oneResolutionPerPass(
  actions: QueueAction[],
  holder: number | undefined,
  stalled: ReadonlySet<number>,
): QueueAction[] {
  const resolutions = actions.filter((action) => action.kind === 'resolve-conflict');
  const first = resolutions.find((action) => !stalled.has(action.pr)) ?? resolutions[0];
  return actions.map((action) => {
    if (action.kind !== 'resolve-conflict') return action;
    if (holder !== undefined) {
      return waitFor(action, `conflict waits for #${holder}, which is about to land`);
    }
    return action === first
      ? action
      : waitFor(action, `conflict waits for #${first!.pr} to settle first`);
  });
}

function waitFor(action: QueueAction, reason: string): QueueAction {
  return { ...action, kind: 'wait', reason };
}

type RawPr = {
  number?: unknown;
  headRefName?: unknown;
  state?: unknown;
  mergeStateStatus?: unknown;
  isDraft?: unknown;
  isCrossRepository?: unknown;
  autoMergeRequest?: unknown;
  changedFiles?: unknown;
};

/**
 * `gh pr list --json` with the fields of `RawPr`.
 *
 * Reads anything malformed as an empty list: a gh blip must degrade to "nothing
 * to reconcile this pass", never to a crash in a phase that runs after the
 * branches are already pushed. An entry missing a field the state machine reads
 * is dropped rather than defaulted — a PR whose status did not arrive must not
 * present as CLEAN.
 *
 * A PR from a fork is dropped: the queue owns a PR by its head branch, and a fork
 * may name its branch anything, so a stranger's PR could pass for the run's own.
 *
 * `changedFiles` is the exception: it is carried through as `null` instead of
 * dropping the entry, so an unreported count still reaches `decideActions` and
 * still shows up in the pass's log and `stillOpen` list. Defaulting it to 0
 * would report every PR as empty; dropping the entry would make the same PR
 * invisible.
 */
export function parsePrQueueJson(stdout: string): QueuedPr[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry: RawPr) => {
    if (typeof entry?.number !== 'number') return [];
    if (typeof entry.headRefName !== 'string') return [];
    if (typeof entry.state !== 'string') return [];
    if (typeof entry.mergeStateStatus !== 'string') return [];
    if (entry.isCrossRepository === true) return [];
    return [
      {
        number: entry.number,
        branch: entry.headRefName,
        state: entry.state as QueuedPr['state'],
        mergeStateStatus: entry.mergeStateStatus,
        isDraft: entry.isDraft === true,
        autoMergeEnabled: Boolean(entry.autoMergeRequest),
        changedFiles: typeof entry.changedFiles === 'number' ? entry.changedFiles : null,
      },
    ];
  });
}

/**
 * `gh pr view <pr> --json closingIssuesReferences` → the issue numbers.
 *
 * `null` for anything malformed, never `[]`: "this PR closes nothing" and "gh
 * did not say" are different answers, and only the first is safe to act on.
 */
export function parseClosingIssuesJson(stdout: string): number[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    return null;
  }
  const refs = (parsed as { closingIssuesReferences?: unknown })?.closingIssuesReferences;
  if (!Array.isArray(refs)) return null;
  const numbers = refs.map((ref: { number?: unknown }) => ref?.number);
  return numbers.every((n): n is number => typeof n === 'number') ? numbers : null;
}

/** Everything the reconciler needs from the outside world. */
export type QueueGateway = {
  /** Open+recently-settled PRs whose head branch this run owns. */
  listOwnedPrs: () => QueuedPr[] | Promise<QueuedPr[]>;
  /** `gh pr update-branch` — true when it succeeded. */
  updateBranch: (action: QueueAction) => boolean;
  /** `gh pr merge --auto` — true when it succeeded. */
  armAutoMerge: (action: QueueAction) => boolean;
  /** `gh pr merge`, at once — true when it succeeded. */
  merge: (action: QueueAction) => boolean;
  /** Merge the base into a DIRTY PR's branch and push it, when every conflict is
   *  an addition to an additive file; otherwise the reason it was refused. */
  resolveConflict: (
    action: QueueAction,
  ) => { ok: true } | { ok: false; reason: string; retry?: boolean };
  /** The issues a PR closes (`closingIssuesReferences`), or `null` when gh
   *  could not say. */
  closingIssues: (pr: number) => number[] | null;
  /** `gh issue comment` — true when it succeeded. */
  commentOnIssue: (issue: number, body: string) => boolean;
  /** Let CI move before looking again. `pass` is the pass just finished. */
  waitBeforeNextPass: (pass: number) => Promise<void>;
  log: (line: string) => void;
};

export type QueueOutcome = {
  passes: number;
  updated: number[];
  armed: number[];
  /** PRs the queue merged itself, in a repository that lands them directly. */
  merged: number[];
  /** DIRTY PRs whose additive conflict the queue resolved and pushed. */
  resolved: number[];
  /** Writes gh refused. */
  failed: number[];
  /** DIRTY, DRAFT, or nothing changed — reported, never touched. */
  conflicted: number[];
  stillOpen: number[];
  /** True when the pass cap was reached with PRs still open. */
  cappedOut: boolean;
};

/**
 * The fewest passes the queue is given, and the cap when no count of PRs is
 * known. The cap is what guarantees the loop ends when CI is simply slower than
 * it, or a PR never leaves BEHIND.
 */
const MIN_QUEUE_PASSES = 6;

/**
 * How many passes a PR may sit in one state, other than DIRTY, and still hold a
 * sibling's conflict for its landing. Under auto-merge a pass is 60 s
 * (QUEUE_PASS_INTERVAL_MS) and the required check takes 5 to 9 minutes, so ten
 * passes let the check finish; a PR still in the same state after them is not
 * moving, a red check say, and stops holding the others for the rest of the run.
 */
export const HOLD_PASSES = 10;

/**
 * Passes one PR can need when every landing makes the next conflict. The
 * resolver takes one PR at a time and each landing re-breaks the rest, so in
 * the worst case they go one after another: a pass to resolve, then a pass to
 * merge. Directly, add one for GitHub to compute mergeability after the push.
 * Under auto-merge the check runs between the two, up to HOLD_PASSES of passes
 * that only wait.
 */
const PASSES_PER_PR: Record<Landing['how'], number> = {
  direct: 3,
  'auto-merge': 2 + HOLD_PASSES,
};

/**
 * The pass cap for a queue that owns `owned` PRs: PASSES_PER_PR for each, one
 * more to see that nothing is left open, and never under MIN_QUEUE_PASSES.
 * Seven PRs directly get 22 passes; five under auto-merge get 61.
 */
export function queuePassCap(owned: number, how: Landing['how']): number {
  return Math.max(MIN_QUEUE_PASSES, 1 + owned * PASSES_PER_PR[how]);
}

const list = (prs: number[]): string => prs.map((n) => `#${n}`).join(', ');

/** One line for the run log — what the loop changed and what a human still owns. */
export function summarizeQueueOutcome(outcome: QueueOutcome): string {
  const parts = [`${outcome.passes} pass(es)`];
  if (outcome.updated.length > 0) parts.push(`updated ${list(outcome.updated)}`);
  if (outcome.armed.length > 0) parts.push(`re-armed ${list(outcome.armed)}`);
  if (outcome.merged.length > 0) parts.push(`merged ${list(outcome.merged)}`);
  if (outcome.resolved.length > 0) parts.push(`resolved ${list(outcome.resolved)}`);
  if (outcome.failed.length > 0) parts.push(`gh refused ${list(outcome.failed)}`);
  if (outcome.conflicted.length > 0) {
    // No longer only conflicts — a PR that changes nothing lands here too, and
    // the per-PR log line above carries the actual reason.
    parts.push(`${list(outcome.conflicted)} need a human`);
  }
  parts.push(
    outcome.stillOpen.length === 0
      ? 'all owned PRs merged or closed'
      : `still open: ${list(outcome.stillOpen)}`,
  );
  return parts.join('; ');
}

/** The state each PR was in last pass, and for how many passes in a row. */
type Stillness = Map<number, { status: PrMergeState; passes: number }>;

type Tally = {
  updated: Set<number>;
  armed: Set<number>;
  merged: Set<number>;
  resolved: Set<number>;
  failed: Set<number>;
  conflicted: Set<number>;
  /** PRs the resolver refused this run: never offered to it again. */
  unresolvable: Set<number>;
  /** Refusals the resolver called passing, by PR: one earns a second try. */
  retried: Set<number>;
  seen: Stillness;
  /** PRs that sat still past HOLD_PASSES: they hold no sibling's conflict. */
  stalled: Set<number>;
};

/**
 * The comment a resolved PR leaves on each issue it closes. The merger met the
 * same conflict first and left a not-merged comment, so this one says plainly
 * that it no longer stands.
 */
export function resolvedConflictComment(pr: number): string {
  return (
    `The host queue resolved PR #${pr}'s conflict with main: both sides only added ` +
    `lines to CHANGELOG.md, so it merged main in, kept both sides, and pushed ` +
    `through the gate. The earlier "requires manual review" no longer applies.`
  );
}

/**
 * Tell the issues a resolved PR closes that its conflict is gone. Unreadable
 * closing references post nothing: a guessed issue number would comment on the
 * wrong thread.
 */
function announceResolution(gateway: QueueGateway, { pr, branch }: QueueAction): void {
  const issues = gateway.closingIssues(pr);
  if (issues === null) {
    gateway.log(
      `  ⚠ #${pr} (${branch}) closing issues unreadable — no resolution comment posted`,
    );
    return;
  }
  const body = resolvedConflictComment(pr);
  for (const issue of issues) {
    if (!gateway.commentOnIssue(issue, body)) {
      gateway.log(`  ⚠ #${pr} (${branch}) could not comment on issue #${issue}`);
    }
  }
}

/** Hand a DIRTY PR to the resolver. True when it is now a human's. */
function resolveConflict(
  gateway: QueueGateway,
  action: QueueAction,
  tally: Tally,
): boolean {
  const { pr, branch } = action;
  const result = gateway.resolveConflict(action);
  if (result.ok) {
    tally.resolved.add(pr);
    gateway.log(
      `  ↻ #${pr} (${branch}) resolved: base merged in, both sides kept, pushed`,
    );
    announceResolution(gateway, action);
    return false;
  }
  if (result.retry === true && !tally.retried.has(pr)) {
    tally.retried.add(pr);
    gateway.log(`  ⚠ #${pr} (${branch}) not resolved, will retry: ${result.reason}`);
    return false;
  }
  tally.unresolvable.add(pr);
  tally.conflicted.add(pr);
  gateway.log(`  ⚠ #${pr} (${branch}) needs a human: ${result.reason}`);
  return true;
}

/** The write each kind makes, and where the queue counts it. */
const WRITES = {
  'update-branch': { write: 'updateBranch', tally: 'updated' },
  'arm-auto-merge': { write: 'armAutoMerge', tally: 'armed' },
  merge: { write: 'merge', tally: 'merged' },
} as const;

/** Apply one action. True when, after it, the PR is waiting on a human. */
function applyAction(gateway: QueueGateway, action: QueueAction, tally: Tally): boolean {
  const { kind, pr, branch, reason } = action;
  if (kind === 'resolve-conflict') return resolveConflict(gateway, action, tally);
  if (kind === 'update-branch' || kind === 'arm-auto-merge' || kind === 'merge') {
    const { write, tally: counted } = WRITES[kind];
    const ok = gateway[write](action);
    tally[ok ? counted : 'failed'].add(pr);
    gateway.log(`  ${ok ? '↻' : '⚠'} #${pr} (${branch}) ${kind}: ${reason}`);
    return false;
  }
  if (kind === 'needs-human') {
    // Once per PR: a sibling still on its way keeps the loop going for many passes.
    if (!tally.conflicted.has(pr)) {
      gateway.log(`  ⚠ #${pr} (${branch}) needs a human: ${reason}`);
    }
    tally.conflicted.add(pr);
    return true;
  }
  return false;
}

/**
 * Count one more pass for each PR still in the state it had last pass. A PR
 * past HOLD_PASSES in one state other than DIRTY joins `stalled` for good: a
 * DIRTY PR is the one being held, and waiting is not its fault.
 */
function noteStillness(prs: QueuedPr[], seen: Stillness, stalled: Set<number>): void {
  for (const { number: pr, mergeStateStatus } of prs) {
    const status = normalizeMergeState(mergeStateStatus);
    const last = seen.get(pr);
    const passes = last?.status === status ? last.passes + 1 : 1;
    seen.set(pr, { status, passes });
    if (status !== 'DIRTY' && passes > HOLD_PASSES) stalled.add(pr);
  }
}

/** Is this PR left to land on its arming, under auto-merge? */
function landsOnArming(queued: QueuedPr): boolean {
  const status = normalizeMergeState(queued.mergeStateStatus);
  return queued.autoMergeEnabled && status !== 'DIRTY' && status !== 'DRAFT';
}

/**
 * The last line of a loop that ran out of passes. Where a repository merges
 * directly, nothing lands a PR left open before the next run tries it again: the
 * stranded-branch rescue skips a branch with an open PR. Under auto-merge an armed
 * PR may still land, once its check passes; a conflict, a draft or an unarmed PR
 * never does.
 */
function capOutLine(maxPasses: number, open: QueuedPr[], how: Landing['how']): string {
  const numbers = (prs: QueuedPr[]): string => list(prs.map((p) => p.number));
  const head =
    `  Queue pass cap (${maxPasses}) reached with ${open.length} PR(s) still open: ` +
    `${numbers(open)}.`;
  if (how === 'direct') {
    return (
      `${head} Nothing else in this run lands them — the stranded-branch rescue skips a ` +
      `branch that has an open PR — so until the next run tries again, a person has to ` +
      `land ${numbers(open)}.`
    );
  }
  const armed = open.filter(landsOnArming);
  const person = open.filter((queued) => !landsOnArming(queued));
  const parts = [head];
  if (person.length > 0) {
    parts.push(
      `Nothing lands ${numbers(person)} on its own — auto-merge never lands a ` +
        `conflict, a draft or a PR it is not armed on — so a person has to.`,
    );
  }
  if (armed.length === 1) {
    parts.push(
      `${numbers(armed)} stays armed and lands on its own only if its required check passes.`,
    );
  } else if (armed.length > 1) {
    parts.push(
      `${numbers(armed)} stay armed and land on their own only if their required checks pass.`,
    );
  }
  return parts.join(' ');
}

function emptyTally(): Tally {
  return {
    updated: new Set(),
    armed: new Set(),
    merged: new Set(),
    resolved: new Set(),
    failed: new Set(),
    conflicted: new Set(),
    unresolvable: new Set(),
    retried: new Set(),
    seen: new Map(),
    stalled: new Set(),
  };
}

/**
 * Loop until every owned PR has landed, or the cap is hit.
 *
 * A single sweep cannot work: updating one branch makes it mergeable, and the
 * merge that follows makes every sibling stale again. Each pass therefore
 * re-reads the queue rather than acting on the previous pass's view.
 *
 * Stops early on two states — no open PRs left (done), and nothing but PRs that
 * need a human (waiting cannot change a conflict the resolver refused).
 */
export async function reconcilePrQueue(
  gateway: QueueGateway,
  maxPasses: number = MIN_QUEUE_PASSES,
  how: Landing['how'] = 'auto-merge',
): Promise<QueueOutcome> {
  const tally = emptyTally();
  let pass = 0;
  let open: QueuedPr[] = [];
  let humanBlocked = false;

  while (pass < maxPasses) {
    pass++;
    const prs = await gateway.listOwnedPrs();
    open = prs.filter((p) => p.state === 'OPEN');
    if (open.length === 0) break;
    noteStillness(open, tally.seen, tally.stalled);
    const actions = planPass(prs, tally.unresolvable, how, tally.stalled);

    const human = actions.map((action) => applyAction(gateway, action, tally));

    if (human.every(Boolean)) {
      humanBlocked = true;
      gateway.log('  Every open PR needs a human — stopping the queue loop.');
      break;
    }
    if (pass < maxPasses) await gateway.waitBeforeNextPass(pass);
  }

  // Only a loop that ran out of passes with work left is a cap-out: stopping
  // because every remaining PR is a human's is a decision, not a budget.
  const cappedOut = !humanBlocked && pass === maxPasses && open.length > 0;
  if (cappedOut) gateway.log(capOutLine(maxPasses, open, how));
  return {
    passes: pass,
    updated: [...tally.updated],
    armed: [...tally.armed],
    merged: [...tally.merged],
    resolved: [...tally.resolved],
    failed: [...tally.failed],
    conflicted: [...tally.conflicted],
    stillOpen: open.map((p) => p.number),
    cappedOut,
  };
}
