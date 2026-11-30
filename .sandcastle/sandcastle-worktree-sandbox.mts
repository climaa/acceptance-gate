// Shared worktree-sandbox creation. The per-issue pipeline
// (sandcastle-run-issue.mts) and the stranded-branch rescue path
// (sandcastle-stranded-branches.mts) both fork a fresh git worktree sandbox
// for a branch off `origin/${BASE_BRANCH}`, with identical pre-flight
// hygiene, retry, and docker/hook config — centralized here so the two
// cannot drift apart.
import { execSync } from 'node:child_process';
import * as sandcastle from '@ai-hero/sandcastle';
import { docker } from '@ai-hero/sandcastle/sandboxes/docker';
import { BASE_BRANCH, turboToken, turboTeam } from './sandcastle-config.mts';
import {
  WORKTREE_PNPM_ENV,
  isInstallTimeout,
  worktreeHooks,
} from './sandcastle-sandbox-hooks.mts';
import { sandboxTurboEnv } from './sandcastle-turbo-cache.mts';
import { SANDBOX_GIT_SETUP_TIMEOUT_MS } from './sandcastle-variables.mts';
import { withRetry } from './sandcastle-lifecycle.mts';
import { isRetryableGitError } from './sandcastle-git-probe.mts';
import { dropStaleTrackingRef } from './sandcastle-git.mts';

// Runs a git setup command with its stderr captured (rather than `stdio:
// 'inherit'`) so a failure is classifiable by isRetryableGitError. Fetch is a
// network hop to github.com, same as the retried createSandbox() call below,
// and was previously the only unretried step of worktree setup.
function runGitStep(command: string): void {
  try {
    execSync(command, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  } catch (err) {
    const e = err as { stderr?: string; message: string };
    throw new Error(e.stderr?.trim() || e.message);
  }
}

/**
 * baseBranch is ignored by createSandbox() when `branch` already exists (the
 * case for a rescued branch) — the sandbox then checks out those existing
 * commits instead of forking a new branch. "Exists" includes a remote-tracking
 * ref of the same name, which `git worktree add` guesses from; a stale one is
 * dropped first so a deleted branch is forked anew.
 */
export async function createWorktreeSandbox(branch: string) {
  // Ensure the base branch is up to date so the worktree forks from the
  // correct tip regardless of what branch the host is currently on. Retried
  // like createSandbox() below — same network hop, same failure class.
  await withRetry(
    async () => runGitStep(`git fetch origin ${BASE_BRANCH}`),
    3,
    3000,
    (err) => isRetryableGitError((err as Error).message),
  );

  // Drop stale .git/worktrees/<name>/ metadata from prior aborted iterations.
  // Without this, git commands in the worktree path fail with "not a git
  // repository" when the directory no longer exists — exit 128 that surfaces
  // as a SandboxLifecycle FiberFailure (stale bind-mount git view).
  execSync('git worktree prune', { stdio: 'inherit' });

  // A branch deleted locally and on origin must not come back at its old commit
  // through the tracking ref the deletion left behind. See dropStaleTrackingRef.
  dropStaleTrackingRef(branch);

  return withRetry(
    () =>
      sandcastle.createSandbox({
        branch,
        baseBranch: `origin/${BASE_BRANCH}`,
        sandbox: docker({
          containerUid: process.getuid?.() ?? 1000,
          containerGid: process.getgid?.() ?? 1000,
          env: { ...sandboxTurboEnv(turboToken, turboTeam), ...WORKTREE_PNPM_ENV },
        }),
        timeouts: { gitSetupMs: SANDBOX_GIT_SETUP_TIMEOUT_MS },
        // worktreeHooks: this mount is a fresh worktree under
        // .sandcastle/worktrees/ with no node_modules of its own, so the startup
        // `pnpm install` both belongs here and stays inside the worktree.
        hooks: worktreeHooks,
      }),
    3,
    3000,
    // An install that timed out has already been retried once inside the
    // hook. Retried here it would run twice more per attempt: 40 more minutes
    // on a registry that just hung twice.
    (err) => !isInstallTimeout(err) && isRetryableGitError((err as Error).message),
  );
}
