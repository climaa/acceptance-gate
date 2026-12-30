// git/gh CLI helpers — branch/worktree/issue lookups used by the
// stranded-branch rescue path and the per-issue implement→review pipeline.
// Read-only except for markIssueNoOp() and markIssueHeld(), which comment and
// label, and pushBranch(); the decisions they act on are pure and live in
// sandcastle-noop-issues.mts and sandcastle-push-hold.mts.
import { execSync, spawn, spawnSync, type ExecSyncOptions } from 'node:child_process';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { withoutAmbientGit } from '../scripts/gate/git-env.mjs';
import { BASE_BRANCH, GATED_PUSH } from './sandcastle-config.mts';
import { type Dirtiness, worktreeReapBlocker } from './sandcastle-worktree-safety.mts';
import {
  parseBranchList,
  parseDirtiness,
  parseIssueJson,
  parseLsRemoteTip,
  parsePositiveCount,
  parsePrimaryWorktree,
  parseWorktreeForBranch,
} from './sandcastle-git-parse.mts';
import {
  type GitProbe,
  classifyIssueViewFailure,
  classifyRevListFailure,
} from './sandcastle-git-probe.mts';
import {
  HOLD_LABEL,
  HOLD_LABEL_COLOR,
  HOLD_LABEL_DESCRIPTION,
  NOOP_LABEL,
  NOOP_LABEL_COLOR,
  NOOP_LABEL_DESCRIPTION,
} from './sandcastle-noop-issues.mts';
import type { PushResult } from './sandcastle-push-hold.mts';
import { type ClosedPr, parseClosedPrs } from './sandcastle-rescue-skip.mts';

// Re-exported from its own type-only module so this module's five importers keep
// `import { IssueRef } from './sandcastle-git.mts'` working unchanged.
export type { IssueRef } from './sandcastle-issue-ref.mts';

// stderr captured off a thrown execSync error (a string because callers pass
// `encoding: 'utf8'`), falling back to the error message.
function stderrOf(err: unknown): string {
  const e = err as { stderr?: unknown; message?: unknown };
  return String(e.stderr ?? e.message ?? '');
}

// Run a read-only git/gh command and return its stdout, or null on any non-zero
// exit. For the lookups whose only failure handling is "a failure means nothing
// is there — fall back to a benign default": it collapses the repeated
// try/execSync/catch-return-default shape into one place. NOT for the probes
// above (they must see WHY the command failed) or markIssueNoOp's writes (each
// catch has its own warning).
export function execOrNull(
  command: string,
  options: ExecSyncOptions = {},
): string | null {
  try {
    return execSync(command, { ...options, encoding: 'utf8' });
  } catch {
    return null;
  }
}

// Does `branch` have commits ahead of origin/BASE_BRANCH? Distinguishes a
// genuinely-absent branch (first run — benign, `absent`) from a git that failed
// to answer (`error`), instead of collapsing both to false. The caller decides
// what an `error` means: main.mts's outcome-partition files it as failed rather
// than let a transient blip mark a real run no-op (F9).
export function probeBranchCommitsAhead(branch: string): GitProbe<boolean> {
  try {
    const out = execSync(`git rev-list --count origin/${BASE_BRANCH}..${branch}`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { kind: 'ok', value: parsePositiveCount(out) };
  } catch (err) {
    const stderr = stderrOf(err);
    return classifyRevListFailure(stderr) === 'absent'
      ? { kind: 'absent' }
      : { kind: 'error', stderr };
  }
}

// Boolean convenience for callers that cannot act on the error/absent
// distinction (the stranded-rescue filter, runIssue's salvage check). Both
// absent and error collapse to false, exactly as before — the strict handling
// lives at the durable-state call site in main.mts, which uses the probe.
export function branchHasCommitsAhead(branch: string): boolean {
  const probe = probeBranchCommitsAhead(branch);
  return probe.kind === 'ok' ? probe.value : false;
}

// A fetch that hangs (a stalled network, a credential prompt) must not hold the
// run; the host's git, never a hook's `GIT_DIR`, and never waiting on a prompt.
const REFRESH_TIMEOUT_MS = 60_000;
export const refreshEnv = () => ({
  ...withoutAmbientGit(),
  GIT_TERMINAL_PROMPT: '0',
  GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -o BatchMode=yes',
});

export function gitOk(cwd: string, args: string[]): boolean {
  return (
    spawnSync('git', args, {
      cwd,
      stdio: 'ignore',
      timeout: REFRESH_TIMEOUT_MS,
      env: refreshEnv(),
    }).status === 0
  );
}

// Bring the host's view of the base up to date before a plan: fetch
// `origin/<base>`, then fast-forward the local `<base>` to it. The planner's
// sandbox bind-mounts this checkout, and a merge lands on GitHub, never here —
// without this the planner reads the base as it stood before the merge phase.
//
// Returns `origin/<base>`'s commit after the fetch, or null when the fetch
// failed (a stale ref would otherwise pass for a fresh one). The fast-forward
// is best-effort and never forced: a diverged base or a working tree the merge
// would overwrite keeps what it has, says so, and the head is still returned,
// because `origin/<base>` is what the planner's ahead-of-base list reads.
export function refreshBase(
  cwd: string = process.cwd(),
  base: string = BASE_BRANCH,
): string | null {
  if (!gitOk(cwd, ['fetch', '-q', 'origin', base])) return null;
  const head = execOrNull(`git rev-parse refs/remotes/origin/${base}`, {
    cwd,
    stdio: 'pipe',
    env: refreshEnv(),
  })?.trim();
  if (!head) return null;
  // `fetch .` updates a branch that is not checked out, refusing a non-fast-
  // forward; the checked-out one takes a fast-forward-only merge instead.
  const forwarded =
    currentBranch(cwd) === base
      ? gitOk(cwd, ['merge', '-q', '--ff-only', `refs/remotes/origin/${base}`])
      : gitOk(cwd, [
          'fetch',
          '-q',
          '.',
          `refs/remotes/origin/${base}:refs/heads/${base}`,
        ]);
  if (!forwarded) {
    console.warn(
      `  ⚠ could not fast-forward ${base} to origin/${base} (${head.slice(0, 7)}); ` +
        'left as it was',
    );
  }
  return head;
}

// Is `branch`'s NET diff against origin/BASE_BRANCH empty? Asked ALONGSIDE
// probeBranchCommitsAhead, never instead of it: a branch that adds something and
// reverts it in the next commit is genuinely ahead of base (the count is real)
// and genuinely has nothing to land, and only the diff can tell the two apart.
//
// Three-dot, like isDocsOnlyDiff: the question is what this branch changed since
// it forked, so base moving ahead on its own must not read as content.
//
// `git diff --quiet` implies --exit-code — 0 means no differences, 1 means
// differences, anything else is a real failure. Missing refs come back through
// git's revision parser with the same "unknown revision / ambiguous argument"
// family that rev-list uses, so the classification is shared.
//
// `cwd` defaults to the process cwd; it exists so a test can drive a scratch
// repo without chdir'ing the whole process, the same seam currentBranch uses.
export function probeBranchDiffEmpty(
  branch: string,
  cwd: string = process.cwd(),
): GitProbe<boolean> {
  try {
    execSync(`git diff --quiet origin/${BASE_BRANCH}...${branch}`, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { kind: 'ok', value: true };
  } catch (err) {
    if ((err as { status?: number }).status === 1) return { kind: 'ok', value: false };
    const stderr = stderrOf(err);
    return classifyRevListFailure(stderr) === 'absent'
      ? { kind: 'absent' }
      : { kind: 'error', stderr };
  }
}

// Boolean convenience for callers that act on the answer directly. Both absent
// and error collapse to false — "has content" — because this answer is what
// durably retires an issue, and a diff nobody could read is not evidence of an
// empty one.
export function branchDiffIsEmpty(branch: string, cwd?: string): boolean {
  const probe = probeBranchDiffEmpty(branch, cwd);
  return probe.kind === 'ok' && probe.value;
}

// The branch the given checkout is on, or null (detached HEAD or not a repo).
// `cwd` defaults to the process cwd; it exists so a test can point at a scratch
// repo without chdir'ing the whole process.
export function currentBranch(cwd: string = process.cwd()): string | null {
  const out = execOrNull('git rev-parse --abbrev-ref HEAD', { cwd });
  return out === null ? null : out.trim() || null;
}

// Put the host checkout back on the branch the run started on (worktree-reaper
// hardening).
//
// The merger sandbox BIND-MOUNTS the host checkout, and merge-prompt.md tells
// the agent to `git checkout <branch>` first (later steps read `HEAD` — the PR
// diff and `gh pr create --head`). That checkout therefore lands on the host and
// outlives the run: afterwards the developer's main checkout sits on a feature
// branch, every later command silently operates on it, and the branch cannot be
// deleted because it is "used by worktree".
//
// `git checkout` never discards work: it carries non-conflicting local changes
// across, and refuses outright when the switch would overwrite them. So the
// failure path here is a warning telling the developer where they are, never
// data loss — which is also why this must NOT be a `checkout --force`.
export function restoreHostBranch(
  startingBranch: string,
  cwd: string = process.cwd(),
): void {
  const now = currentBranch(cwd);
  if (now === null || now === startingBranch) return;
  try {
    execSync(`git checkout ${startingBranch}`, { cwd, stdio: 'pipe' });
    console.log(
      `  🔙 restored host checkout to ${startingBranch} (merger left it on ${now})`,
    );
  } catch (err) {
    console.warn(
      `  ⚠ host checkout is on ${now}, could not restore ${startingBranch}: ` +
        `${(err as Error).message}. Run \`git checkout ${startingBranch}\` before continuing.`,
    );
  }
}

export function listSandcastleBranches(): string[] {
  const out = execOrNull(
    `git for-each-ref --format='%(refname:short)' refs/heads/sandcastle/`,
  );
  return out === null ? [] : parseBranchList(out);
}

// Re-exported from sandcastle-git-parse.mts, where it is unit-tested. Kept on
// this module's surface because four call sites already import it from here.
export { parseIssueIdFromBranch } from './sandcastle-git-parse.mts';

// `labels` is what carries the per-issue model overrides (`sc:…`). It is
// fetched here, deterministically, rather than being threaded through the
// planner's <plan> JSON: a mechanism that decides cost and capability must not
// depend on an agent faithfully echoing strings, and the stranded-rescue path
// builds IssueRefs without the planner at all.
export type FetchedIssue = { title: string; state: string; labels: string[] };

// Probe an issue's state + labels. `absent` = gh resolved the query but the
// issue is gone; `error` = gh itself failed (auth/network/rate-limit) OR
// returned output we cannot parse. main.mts's eligibility pass throws on
// `error` rather than run the issue on default models with its sc:* overrides
// silently dropped (F9) — the same failure assertGhAvailable guards against.
export function probeIssue(id: string): GitProbe<FetchedIssue> {
  try {
    const out = execSync(`gh issue view ${id} --json title,state,labels`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const parsed = parseIssueJson(out);
    // gh succeeded but the JSON was unreadable — an error, not "no labels".
    return parsed
      ? { kind: 'ok', value: parsed }
      : { kind: 'error', stderr: 'gh issue view returned unparseable output' };
  } catch (err) {
    const stderr = stderrOf(err);
    return classifyIssueViewFailure(stderr) === 'absent'
      ? { kind: 'absent' }
      : { kind: 'error', stderr };
  }
}

// Boolean/null convenience for the stranded-rescue path, which already logs and
// skips on a null result. Both absent and error collapse to null, as before.
export function fetchIssue(id: string): FetchedIssue | null {
  const probe = probeIssue(id);
  return probe.kind === 'ok' ? probe.value : null;
}

// Record that a pipeline ran on this issue and produced nothing: a comment
// explaining what happened, then NOOP_LABEL so later iterations and later runs
// skip it. Never closes the issue — see sandcastle-noop-issues.mts.
//
// Every step fails soft. The caller also holds a run-scoped exclusion set, so a
// gh outage degrades to "not marked durably", not to "spins until
// MAX_ITERATIONS"; and a failed label add must not lose the comment that
// explains the situation to a human.
export function markIssueNoOp(
  id: string,
  body: string,
): { commented: boolean; labeled: boolean } {
  return commentAndLabel(id, body, {
    name: NOOP_LABEL,
    color: NOOP_LABEL_COLOR,
    description: NOOP_LABEL_DESCRIPTION,
  });
}

// The same two writes for an issue whose host push failed: one comment naming
// the failed checks, and HOLD_LABEL (sandcastle-push-hold.mts).
export function markIssueHeld(
  id: string,
  body: string,
): { commented: boolean; labeled: boolean } {
  return commentAndLabel(id, body, {
    name: HOLD_LABEL,
    color: HOLD_LABEL_COLOR,
    description: HOLD_LABEL_DESCRIPTION,
  });
}

// Post one comment on issue `id`. Fails soft: a warning and false.
export function commentOnIssue(id: string, body: string): boolean {
  try {
    // Body on stdin: it is a multi-line template with backticks and quotes,
    // none of which survive interpolation into a shell command intact.
    execSync(`gh issue comment ${id} --body-file -`, {
      input: body,
      stdio: 'pipe',
    });
    return true;
  } catch (err) {
    console.warn(`  ⚠ could not comment on #${id}: ${(err as Error).message}`);
    return false;
  }
}

// The bodies of issue `id`'s comments, or [] when gh cannot answer.
export function issueCommentBodies(id: string): string[] {
  const out = execOrNull(
    `gh issue view ${id} --json comments --jq '.comments[].body | @json'`,
  );
  if (out === null) return [];
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return String(JSON.parse(line));
      } catch {
        return '';
      }
    });
}

function commentAndLabel(
  id: string,
  body: string,
  label: { name: string; color: string; description: string },
): { commented: boolean; labeled: boolean } {
  const commented = commentOnIssue(id, body);

  // `gh issue edit --add-label` refuses labels that do not exist, so create it
  // on first use. A failure here is expected on every subsequent call (the
  // label already exists) — the add below is what actually reports success.
  try {
    execSync(
      `gh label create "${label.name}" --color ${label.color} ` +
        `--description "${label.description}"`,
      { stdio: 'pipe' },
    );
  } catch {
    // Already exists, or the token cannot create labels — the add tells us.
  }

  let labeled = false;
  try {
    execSync(`gh issue edit ${id} --add-label "${label.name}"`, {
      stdio: 'pipe',
    });
    labeled = true;
  } catch (err) {
    console.warn(`  ⚠ could not label #${id} ${label.name}: ${(err as Error).message}`);
  }

  return { commented, labeled };
}

// Output kept from one push: enough for the gate's closing summary line, which
// is printed last, without holding a whole turbo log in memory.
const PUSH_OUTPUT_KEEP = 200_000;

// Push `branch` to origin from the host. The gate runs here, so its output is
// echoed live for the operator AND kept, because a failure is held with a
// comment that names the checks the gate printed (sandcastle-push-hold.mts).
// Never rejects: a push that cannot even start is a failed push.
export function pushBranch(branch: string): Promise<PushResult> {
  return new Promise((resolve) => {
    let output = '';
    const keep = (chunk: Buffer, sink: NodeJS.WriteStream) => {
      sink.write(chunk);
      output = (output + chunk.toString()).slice(-PUSH_OUTPUT_KEEP);
    };
    const child = spawn(process.execPath, [GATED_PUSH, 'origin', branch], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (chunk: Buffer) => keep(chunk, process.stdout));
    child.stderr.on('data', (chunk: Buffer) => keep(chunk, process.stderr));
    child.on('error', (err) => resolve({ ok: false, output: `${output}${err.message}` }));
    child.on('close', (code) => resolve({ ok: code === 0, output }));
  });
}

// The sha `branch` points at locally, or null when it cannot be read.
export function localBranchTip(branch: string): string | null {
  const out = execOrNull(`git rev-parse --verify --quiet refs/heads/${branch}`);
  return out === null ? null : out.trim() || null;
}

// The sha origin's `branch` points at, or null when origin has no such branch
// or could not be reached — read live, never from the local remote-tracking ref.
export function remoteBranchTip(branch: string): string | null {
  const out = execOrNull(`git ls-remote --heads origin ${branch}`);
  return out === null ? null : parseLsRemoteTip(out, branch);
}

// The most recent closed PRs (merged ones included), for the rescue's
// closed-unmerged rule (sandcastle-rescue-skip.mts). [] when gh cannot answer.
export function listClosedPrs(): ClosedPr[] {
  const out = execOrNull(
    'gh pr list --state closed --limit 200 --json number,headRefName,mergedAt',
  );
  return out === null ? [] : parseClosedPrs(out);
}

// Would merging `branch` into origin/BASE_BRANCH conflict? `git merge-tree
// --write-tree` performs the merge without touching the index or any worktree:
// exit 0 is clean, exit 1 with the merged tree's id on stdout is conflicts.
// git also exits 1 when it cannot read a revision, printing nothing on stdout,
// so the tree id is what tells the two apart. A failure reads as "no conflict":
// a probe that could not run never strands work on its own, and build-verify
// still stands between the branch and the merger.
export function branchConflictsWithBase(
  branch: string,
  cwd: string = process.cwd(),
): boolean {
  try {
    execSync(`git merge-tree --write-tree origin/${BASE_BRANCH} ${branch}`, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return false;
  } catch (err) {
    const e = err as { status?: number; stdout?: unknown };
    return e.status === 1 && /^[0-9a-f]{40,64}\b/.test(String(e.stdout ?? ''));
  }
}

// Drop `refs/remotes/origin/<branch>` when `branch` has no local ref and origin
// no longer has it.
//
// This is how a deleted branch came back at its old commit. The worktree
// sandbox runs `git worktree add <path> <branch>`, and with no local branch git
// guesses the remote one: a tracking ref of that name makes it
// `--track -b <branch> <path> origin/<branch>`. A human deleting the branch on
// GitHub leaves the tracking ref behind, because the run only ever fetches the
// base branch and never prunes. Without it, the add fails over to forking a new
// branch from the base, which is what a re-implementation should start from.
//
// If ls-remote cannot reach origin the ref is dropped too: it is a cache of
// origin, never the only copy of anything, and a later fetch restores it.
// `cwd` is the test seam, as for currentBranch.
export function dropStaleTrackingRef(
  branch: string,
  cwd: string = process.cwd(),
): boolean {
  const opts = { cwd, stdio: ['ignore', 'pipe', 'ignore'] } as ExecSyncOptions;
  if (execOrNull(`git rev-parse --verify --quiet refs/heads/${branch}`, opts)?.trim()) {
    return false;
  }
  const tracking = `refs/remotes/origin/${branch}`;
  if (!execOrNull(`git rev-parse --verify --quiet ${tracking}`, opts)?.trim()) {
    return false;
  }
  const remote = execOrNull(`git ls-remote --heads origin ${branch}`, opts);
  if (remote !== null && parseLsRemoteTip(remote, branch) !== null) return false;
  if (execOrNull(`git update-ref -d ${tracking}`, opts) === null) return false;
  console.log(
    `  🧹 dropped stale ${tracking}: origin no longer has ${branch}, ` +
      `so it is re-created from the current base`,
  );
  return true;
}

export function branchHasOpenPr(branch: string): boolean {
  const out = execOrNull(
    `gh pr list --head ${branch} --state open --json number --jq 'length'`,
  );
  return out !== null && Number(out.trim()) > 0;
}

// The primary repository checkout. `git worktree list --porcelain` always
// reports it FIRST — that ordering is the documented contract and is what
// makes this cheap to identify (worktree-reaper hardening).
function primaryWorktreePath(): string | null {
  const out = execOrNull('git worktree list --porcelain');
  return out === null ? null : parsePrimaryWorktree(out);
}

// Working-tree state of `worktreePath`. Fails CLOSED: a missing or broken
// checkout reports "unreadable", which blocks the reap just as "dirty" does —
// but says so accurately in the log rather than claiming uncommitted work.
// git's own stderr is swallowed so a missing path does not print a bare
// `fatal:` line above our explanation.
function worktreeDirtiness(worktreePath: string): Dirtiness {
  // stderr ignored so a missing path does not print a bare `fatal:` above our
  // explanation; a non-zero exit means we could not inspect it → "unreadable".
  const out = execOrNull(`git -C "${worktreePath}" status --porcelain`, {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return out === null ? 'unreadable' : parseDirtiness(out);
}

// Reason to SKIP removing `worktreePath`, or null when it is safe to reap.
// Thin IO wrapper: the rules themselves are pure and unit-tested in
// sandcastle-worktree-safety.mts.
export function worktreeReapBlockerFor(worktreePath: string): string | null {
  return worktreeReapBlocker({
    worktreePath,
    primaryPath: primaryWorktreePath(),
    dirtiness: worktreeDirtiness(worktreePath),
  });
}

// Returns the filesystem path of the worktree that has `branch` checked out,
// or null if the branch is not registered as a worktree.
export function findWorktreeForBranch(branch: string): string | null {
  const out = execOrNull('git worktree list --porcelain');
  return out === null ? null : parseWorktreeForBranch(out, branch);
}
