// Parallel Planner with Review — the composition root.
//
// The orchestrator's mechanics are split across sibling `sandcastle-*.mts`
// files by concern (config, agent profiles, git/gh queries, build-verify,
// stranded-branch rescue, the merge phase, the per-issue pipeline, and
// lifecycle/retry helpers). The preflight and the plan→execute→merge loop live
// in sandcastle-orchestrator-loop.mts, behind runOrchestrator(deps); this file
// only hands it the real implementations of every effect and starts it.
//
// Usage:
//   npx tsx .sandcastle/main.mts
// Or add to package.json:
//   "scripts": { "sandcastle": "npx tsx .sandcastle/main.mts" }

import * as sandcastle from '@ai-hero/sandcastle';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { dropAmbientGit } from '../scripts/gate/git-env.mjs';
import {
  BASE_BRANCH,
  MAX_ITERATIONS,
  assertGhAvailable,
  logTurboCacheStatus,
} from './sandcastle-config.mts';
import { assertEnvOverridesValid } from './sandcastle-agent-profiles.mts';
import { assertSandboxEnvAllowed } from './sandcastle-env-allowlist.mts';
import { refuseWithoutDocker } from './sandcastle-docker-preflight.mts';
import {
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
import { watchHost } from './sandcastle-host-integrity.mts';
import { ensureImageFreshness } from './sandcastle-image-freshness.mts';
import {
  installGracefulShutdown,
  reapExitedContainers,
} from './sandcastle-lifecycle.mts';
import { hostReceiptProbe, startingMain } from './sandcastle-main-receipt.mts';
import { runMerger } from './sandcastle-merge.mts';
import { runOrchestrator } from './sandcastle-orchestrator-loop.mts';
import { listOpenPrs, refreshQueuedPrs } from './sandcastle-pr-queue-gh.mts';
import { recordPush } from './sandcastle-push-log.mts';
import { runIssue } from './sandcastle-run-issue.mts';
import { refuseStaleCheckout } from './sandcastle-stale-checkout.mts';
import {
  collectStrandedIssues,
  verifyStrandedBranches,
} from './sandcastle-stranded-branches.mts';

// Before anything runs git: a `GIT_DIR` inherited from a hook would point every
// call, the library's own included, at the repository that hook was pushing.
dropAmbientGit();

// On exit, not after the loop: a run that dies on a signal or a throw is the one
// most likely to have left something behind.
const checkHost = watchHost(process.cwd(), BASE_BRANCH);
process.on('exit', () => {
  for (const line of checkHost()) console.warn(`  ⚠ ${line}`);
});

await runOrchestrator({
  baseBranch: BASE_BRANCH,
  maxIterations: MAX_ITERATIONS,
  cwd: process.cwd(),
  assertGhAvailable,
  logTurboCacheStatus,
  installGracefulShutdown,
  assertEnvOverridesValid,
  assertSandboxEnvAllowed,
  refuseWithoutDocker,
  refuseStaleCheckout,
  reapExitedContainers,
  ensureImageFreshness,
  startingMain,
  hostReceiptProbe,
  refreshBase,
  run: sandcastle.run,
  probeIssue,
  probeBranchCommitsAhead,
  probeBranchDiffEmpty,
  markIssueNoOp,
  markIssueHeld,
  commentOnIssue,
  pushBranch,
  recordPush,
  localBranchTip,
  remoteBranchTip,
  collectStrandedIssues,
  verifyStrandedBranches,
  listOpenPrs,
  refreshQueuedPrs,
  runMerger,
  runIssue,
});
