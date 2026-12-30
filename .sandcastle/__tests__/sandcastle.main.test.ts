import * as sandcastle from '@ai-hero/sandcastle';
import { assertEnvOverridesValid } from '../sandcastle-agent-profiles.mts';
import {
  BASE_BRANCH,
  MAX_ITERATIONS,
  assertGhAvailable,
  logTurboCacheStatus,
} from '../sandcastle-config.mts';
import { assertSandboxEnvAllowed } from '../sandcastle-env-allowlist.mts';
import { refuseWithoutDocker } from '../sandcastle-docker-preflight.mts';
import * as git from '../sandcastle-git.mts';
import { watchHost } from '../sandcastle-host-integrity.mts';
import { ensureImageFreshness } from '../sandcastle-image-freshness.mts';
import {
  installGracefulShutdown,
  reapExitedContainers,
} from '../sandcastle-lifecycle.mts';
import { hostReceiptProbe, startingMain } from '../sandcastle-main-receipt.mts';
import { runMerger } from '../sandcastle-merge.mts';
import { runOrchestrator } from '../sandcastle-orchestrator-loop.mts';
import { listOpenPrs, refreshQueuedPrs } from '../sandcastle-pr-queue-gh.mts';
import { recordPush } from '../sandcastle-push-log.mts';
import { runIssue } from '../sandcastle-run-issue.mts';
import { refuseStaleCheckout } from '../sandcastle-stale-checkout.mts';
import {
  collectStrandedIssues,
  verifyStrandedBranches,
} from '../sandcastle-stranded-branches.mts';

/**
 * main.mts is the composition root: importing it starts the run. The run itself
 * is stubbed, so importing it here only shows what main.mts hands over — each
 * dependency must be the real implementation, never a stand-in, or the
 * orchestrator would run against something other than gh, git and Docker.
 */

vi.mock('../sandcastle-orchestrator-loop.mts', () => ({
  runOrchestrator: vi.fn(async () => undefined),
}));

// The real one would put this checkout's own settings back as the suite exits.
vi.mock('../sandcastle-host-integrity.mts', () => ({
  watchHost: vi.fn(() => () => ['host core.bare: false → true, put back']),
}));

describe('main.mts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('starts the orchestrator once, wired to the real implementations', async () => {
    // Arrange
    const expected = {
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
      refreshBase: git.refreshBase,
      run: sandcastle.run,
      probeIssue: git.probeIssue,
      probeBranchCommitsAhead: git.probeBranchCommitsAhead,
      probeBranchDiffEmpty: git.probeBranchDiffEmpty,
      markIssueNoOp: git.markIssueNoOp,
      markIssueHeld: git.markIssueHeld,
      commentOnIssue: git.commentOnIssue,
      pushBranch: git.pushBranch,
      recordPush,
      localBranchTip: git.localBranchTip,
      remoteBranchTip: git.remoteBranchTip,
      collectStrandedIssues,
      verifyStrandedBranches,
      listOpenPrs,
      refreshQueuedPrs,
      runMerger,
      runIssue,
    };

    // Act
    await import('../main.mts');

    // Assert
    expect(runOrchestrator).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runOrchestrator).mock.calls[0]![0]).toStrictEqual(expected);
  });

  it('checks the host as the process exits, with no repository inherited', async () => {
    // Arrange
    vi.stubEnv('GIT_DIR', '/somewhere/.git');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const on = vi.spyOn(process, 'on').mockReturnValue(process);
    await import('../main.mts');
    const onExit = on.mock.calls.find(([event]) => event === 'exit')![1];

    // Act
    onExit(0);

    // Assert
    expect(watchHost).toHaveBeenCalledWith(process.cwd(), BASE_BRANCH);
    expect(warn).toHaveBeenCalledWith('  ⚠ host core.bare: false → true, put back');
    expect(process.env.GIT_DIR).toBeUndefined();
  });
});
