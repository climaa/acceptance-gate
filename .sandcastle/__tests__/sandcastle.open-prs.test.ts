import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveDirtyBranch } from '../sandcastle-additive-merge.mts';
import type { IssueRef } from '../sandcastle-issue-ref.mts';
import { HOLD_LABEL } from '../sandcastle-noop-issues.mts';
import {
  type OrchestratorDeps,
  runOrchestrator,
} from '../sandcastle-orchestrator-loop.mts';
import { reconcilePrQueue, type QueuedPr } from '../sandcastle-pr-queue.mts';
import { disableAutoGc, removeScratch } from './scratch-remote';

/**
 * A run lands the pull requests an earlier run left open before it plans, and
 * one of its own still open at the end is named and fails the run. Driven through
 * runOrchestrator over a small GitHub held in memory: its PRs, its issues and what
 * the queue does to them. The first case runs the real queue and the real
 * resolver on a scratch repository.
 */

vi.mock('../sandcastle-sandbox-hooks.mts', () => ({
  headSandboxOptions: vi.fn(() => ({})),
}));
vi.mock('../sandcastle-agent-profiles.mts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sandcastle-agent-profiles.mts')>()),
  agentFor: vi.fn((role: string) => ({ agent: role })),
}));

const LEFT = 'sandcastle/issue-41-left-open';
const NEXT: IssueRef = {
  id: '42',
  title: 'Blocked by #41',
  branch: 'sandcastle/issue-42-blocked',
};

function pr(overrides: Partial<QueuedPr> = {}): QueuedPr {
  return {
    number: 7,
    branch: LEFT,
    state: 'OPEN',
    mergeStateStatus: 'CLEAN',
    isDraft: false,
    autoMergeEnabled: true,
    changedFiles: 1,
    ...overrides,
  };
}

/** GitHub as the run sees it, and every effect the run has on it, in order. */
function world(prs: QueuedPr[], labels: Record<string, string[]> = {}) {
  const events: string[] = [];
  const github = { prs, closed: new Set<string>() };
  const land = (branch: string) => {
    github.prs = github.prs.filter((open) => open.branch !== branch);
    github.closed.add(/issue-(\d+)/.exec(branch)![1]!);
  };
  const deps = {
    baseBranch: 'main',
    maxIterations: 1,
    cwd: '/repo',
    assertGhAvailable: vi.fn(),
    logTurboCacheStatus: vi.fn(),
    installGracefulShutdown: vi.fn(() => new AbortController()),
    assertEnvOverridesValid: vi.fn(),
    assertSandboxEnvAllowed: vi.fn(),
    refuseWithoutDocker: vi.fn(),
    refuseStaleCheckout: vi.fn(),
    reapExitedContainers: vi.fn(() => 0),
    ensureImageFreshness: vi.fn(),
    startingMain: vi.fn(() => 'aaaaaaa1'),
    hostReceiptProbe: vi.fn(() => ({
      refresh: () => ({ main: true, notes: true }),
      head: () => 'aaaaaaa1',
      verify: () => 'verified' as const,
    })),
    refreshBase: vi.fn(() => 'aaaaaaa1'),
    // The planner leaves an issue out while the one it is blocked by is open.
    run: vi.fn(async () => {
      events.push('plan');
      const issues = github.closed.has('41') && !github.closed.has('42') ? [NEXT] : [];
      return { stdout: `<plan>${JSON.stringify({ issues })}</plan>` } as never;
    }),
    probeIssue: vi.fn((id: string) => ({
      kind: 'ok' as const,
      value: { title: 'x', state: 'OPEN', labels: labels[id] ?? [] },
    })),
    probeBranchCommitsAhead: vi.fn(() => ({ kind: 'ok' as const, value: true })),
    probeBranchDiffEmpty: vi.fn(() => ({ kind: 'ok' as const, value: false })),
    markIssueNoOp: vi.fn(() => ({ commented: true, labeled: true })),
    markIssueHeld: vi.fn(() => ({ commented: true, labeled: true })),
    commentOnIssue: vi.fn(() => true),
    pushBranch: vi.fn(async () => ({ ok: true, output: '' })),
    recordPush: vi.fn(),
    localBranchTip: vi.fn(() => 'tip'),
    remoteBranchTip: vi.fn(() => 'tip'),
    collectStrandedIssues: vi.fn(() => []),
    verifyStrandedBranches: vi.fn(async (stranded: IssueRef[]) => [...stranded]),
    listOpenPrs: vi.fn((): QueuedPr[] | null => github.prs),
    refreshQueuedPrs: vi.fn(async (branches: string[]) => {
      events.push(`queue ${branches.join(', ')}`);
      branches.forEach(land);
      return null;
    }),
    runMerger: vi.fn(async (refs: IssueRef[]) => refs.forEach((ref) => land(ref.branch))),
    runIssue: vi.fn(async (issue: IssueRef) => {
      events.push(`implement #${issue.id}`);
      return { commits: ['c1'] } as never;
    }),
  } satisfies OrchestratorDeps;
  return { deps, events, github, land };
}

const logged = () =>
  [console.log, console.warn, console.error]
    .flatMap((method) => vi.mocked(method).mock.calls)
    .map((args) => args.join(' '))
    .join('\n');

const changelog = (...entries: string[]) =>
  ['## Unreleased', '', '- old', ...entries, ''].join('\n');

/** A scratch origin whose `main` and LEFT both added a line to CHANGELOG.md. */
function crossedChangelog(scratch: string) {
  const origin = join(scratch, 'origin.git');
  const host = join(scratch, 'host');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: host, encoding: 'utf8' });
  const commit = (text: string) => {
    writeFileSync(join(host, 'CHANGELOG.md'), text);
    git('add', '-A');
    git('commit', '-qm', 'change');
  };
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  disableAutoGc(origin);
  execFileSync('git', ['clone', '-q', origin, host], { stdio: 'pipe' });
  git('config', 'user.name', 'test');
  git('config', 'user.email', 'test@example.com');
  commit(changelog());
  git('push', '-q', 'origin', 'HEAD:main');
  git('checkout', '-qb', LEFT);
  commit(changelog('- from the leftover'));
  git('push', '-q', 'origin', LEFT);
  git('checkout', '-q', 'main');
  commit(changelog('- from main'));
  git('push', '-q', 'origin', 'main');
  return { host, git };
}

describe('the pull requests an earlier run left open', () => {
  let scratch: string | undefined;

  beforeEach(() => {
    process.exitCode = undefined;
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation(() => undefined);
    }
  });

  afterEach(() => {
    process.exitCode = undefined;
    vi.restoreAllMocks();
    if (scratch !== undefined) removeScratch(scratch);
    scratch = undefined;
  });

  it('lands one whose only conflict is CHANGELOG.md, then plans the issue it blocked', async () => {
    // Arrange
    scratch = mkdtempSync(join(tmpdir(), 'open-prs-'));
    const { host, git } = crossedChangelog(scratch);
    const { deps, events, github, land } = world([pr({ mergeStateStatus: 'DIRTY' })]);
    const push = (sha: string, branch: string) => {
      git('push', '-q', 'origin', `${sha}:refs/heads/${branch}`);
      github.prs = [pr({ mergeStateStatus: 'CLEAN' })];
      return true;
    };
    deps.refreshQueuedPrs.mockImplementation((branches) =>
      reconcilePrQueue(
        {
          listOwnedPrs: () => github.prs.filter((open) => branches.includes(open.branch)),
          updateBranch: () => false,
          armAutoMerge: () => false,
          merge: ({ branch }) => {
            events.push(`merge ${branch}`);
            land(branch);
            return true;
          },
          resolveConflict: ({ branch }) =>
            resolveDirtyBranch(branch, host, { install: () => true, push }),
          closingIssues: () => [41],
          commentOnIssue: () => true,
          waitBeforeNextPass: async () => undefined,
          log: () => undefined,
        },
        6,
        'direct',
      ).then(() => null),
    );

    // Act
    await runOrchestrator(deps);

    // Assert
    expect(events).toEqual([`merge ${LEFT}`, 'plan', 'implement #42']);
    git('fetch', '-q', 'origin');
    expect(git('show', `origin/${LEFT}:CHANGELOG.md`)).toMatch(
      /- from the leftover\n- from main|- from main\n- from the leftover/,
    );
    expect(process.exitCode).toBeUndefined();
  });

  it('hands the queue its own branches alone, once, and the signal of the run', async () => {
    // Arrange
    const { deps, events } = world([
      pr(),
      pr({ number: 8, branch: 'someone/their-branch' }),
      pr({ number: 9, branch: 'sandcastle/issue-43-$(touch x)' }),
    ]);
    deps.maxIterations = 2;

    // Act
    await runOrchestrator(deps);

    // Assert
    expect(deps.refreshQueuedPrs).toHaveBeenCalledTimes(1);
    expect(deps.refreshQueuedPrs).toHaveBeenCalledWith([LEFT], expect.any(AbortSignal));
    expect(events[0]).toBe(`queue ${LEFT}`);
    expect(process.exitCode).toBeUndefined();
  });

  it.each([
    ['whose issue is on hold', pr(), { '41': [HOLD_LABEL] }, /#41 is on hold/],
    [
      'that is a draft, conflict or not',
      pr({ isDraft: true, mergeStateStatus: 'DIRTY' }),
      {},
      /a draft/,
    ],
  ])(
    'leaves one %s alone, and names it without failing the run',
    async (_, open, labels, why) => {
      // Arrange
      const { deps, events } = world([open], labels as Record<string, string[]>);

      // Act
      await runOrchestrator(deps);

      // Assert
      expect(deps.refreshQueuedPrs).not.toHaveBeenCalled();
      expect(events).toEqual(['plan']);
      expect(logged()).toMatch(/pull request left alone:\n {2}#7 /);
      expect(logged()).toMatch(why);
      expect(process.exitCode).toBeUndefined();
    },
  );

  it('leaves one alone when gh cannot say whether its issue is on hold, and fails the run', async () => {
    // Arrange
    const { deps, events } = world([pr()]);
    deps.probeIssue.mockReturnValue({ kind: 'error', stderr: 'HTTP 502' } as never);

    // Act
    await runOrchestrator(deps);

    // Assert
    expect(deps.refreshQueuedPrs).not.toHaveBeenCalled();
    expect(events).toEqual(['plan']);
    expect(logged()).toMatch(/still open:\n {2}#7 .*could not read whether #41/);
    expect(process.exitCode).toBe(1);
  });

  it('plans all the same when the queue cannot land one, then names it and fails', async () => {
    // Arrange
    const { deps, events } = world([pr({ mergeStateStatus: 'DIRTY' })]);
    deps.refreshQueuedPrs.mockResolvedValue(null);

    // Act
    await runOrchestrator(deps);

    // Assert
    expect(events).toEqual(['plan']);
    expect(logged()).toContain(
      `pull request still open:\n  #7 (${LEFT}) — merge state DIRTY`,
    );
    expect(process.exitCode).toBe(1);
  });

  it('asks once and prints nothing when nothing is open', async () => {
    // Arrange
    const { deps } = world([]);

    // Act
    await runOrchestrator(deps);

    // Assert
    expect(deps.listOpenPrs).toHaveBeenCalledTimes(1);
    expect(deps.probeIssue).not.toHaveBeenCalled();
    expect(deps.refreshQueuedPrs).not.toHaveBeenCalled();
    expect(logged()).not.toMatch(/pull request|PR #/);
    expect(process.exitCode).toBeUndefined();
  });

  it('names a pull request this run opened and did not land, and fails', async () => {
    // Arrange
    const { deps, github } = world([]);
    github.closed.add('41');
    deps.runMerger.mockImplementation(async () => {
      github.prs = [pr({ number: 12, branch: NEXT.branch, mergeStateStatus: 'BLOCKED' })];
    });

    // Act
    await runOrchestrator(deps);

    // Assert
    expect(logged()).toContain(`#12 (${NEXT.branch}) — merge state BLOCKED`);
    expect(process.exitCode).toBe(1);
  });

  it('warns, plans and fails the run when gh cannot list the pull requests', async () => {
    // Arrange
    const { deps, events } = world([]);
    deps.listOpenPrs.mockReturnValue(null);

    // Act
    await runOrchestrator(deps);

    // Assert
    expect(events).toEqual(['plan']);
    expect(logged()).toMatch(/could not list the open pull requests; planning/);
    expect(logged()).toMatch(/could not list the open pull requests; some may not/);
    expect(process.exitCode).toBe(1);
  });
});
