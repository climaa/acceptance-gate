import * as git from '../sandcastle-git.mts';
import { collectStrandedIssues } from '../sandcastle-stranded-branches.mts';
import { rescueSkipMarker } from '../sandcastle-rescue-skip.mts';

/**
 * The rescue pushed a nine-day-old branch, forked from an old main, into a PR
 * that conflicted with main; after a human closed it unmerged, the next run
 * opened a second one (#923). A stale branch is now skipped, with a log line
 * and one issue comment saying why.
 *
 * Real calls into collectStrandedIssues: git and gh are the only things mocked.
 */

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));
vi.mock('../sandcastle-git.mts', () => ({
  branchConflictsWithBase: vi.fn(() => false),
  branchDiffIsEmpty: vi.fn(() => false),
  branchHasCommitsAhead: vi.fn(() => true),
  branchHasOpenPr: vi.fn(() => false),
  commentOnIssue: vi.fn(() => true),
  fetchIssue: vi.fn(),
  findWorktreeForBranch: vi.fn(() => null),
  issueCommentBodies: vi.fn(() => []),
  listClosedPrs: vi.fn(() => []),
  listSandcastleBranches: vi.fn(),
  localBranchTip: vi.fn(() => 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0'),
  markIssueNoOp: vi.fn(() => ({ commented: true, labeled: true })),
  parseIssueIdFromBranch: vi.fn(
    (branch: string) => /issue-(\d+)/.exec(branch)?.[1] ?? null,
  ),
  worktreeReapBlockerFor: vi.fn(() => null),
}));

const BRANCH = 'sandcastle/issue-301-old-work';
const TIP = 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0';

function logged(): string[] {
  return [
    ...vi.mocked(console.log).mock.calls,
    ...vi.mocked(console.warn).mock.calls,
  ].flat() as string[];
}

describe('stranded rescue — a stale branch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(git.branchConflictsWithBase).mockReturnValue(false);
    vi.mocked(git.listClosedPrs).mockReturnValue([]);
    vi.mocked(git.issueCommentBodies).mockReturnValue([]);
    vi.mocked(git.listSandcastleBranches).mockReturnValue([BRANCH]);
    vi.mocked(git.fetchIssue).mockReturnValue({
      title: 'old work',
      state: 'OPEN',
      labels: [],
    });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('is skipped when it does not merge cleanly into the base, with a log line and a comment', () => {
    // Arrange
    vi.mocked(git.branchConflictsWithBase).mockReturnValue(true);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded).toEqual([]);
    expect(logged()).toContainEqual(
      expect.stringContaining(
        `skipping stranded branch ${BRANCH}: it does not merge cleanly into origin/`,
      ),
    );
    expect(git.commentOnIssue).toHaveBeenCalledExactlyOnceWith(
      '301',
      expect.stringContaining(rescueSkipMarker(BRANCH, 'conflicts', TIP)),
    );
  });

  it('is skipped when its issue had a PR closed unmerged', () => {
    // Arrange
    vi.mocked(git.listClosedPrs).mockReturnValue([
      { number: 917, headRefName: BRANCH, mergedAt: null },
    ]);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded).toEqual([]);
    expect(logged()).toContainEqual(
      expect.stringContaining(
        `skipping stranded branch ${BRANCH}: #301 had PR #917 closed unmerged`,
      ),
    );
    expect(git.commentOnIssue).toHaveBeenCalledExactlyOnceWith(
      '301',
      expect.stringContaining('PR #917 closed unmerged'),
    );
  });

  it('says nothing new on the issue when a run already commented at this tip', () => {
    // Arrange
    vi.mocked(git.branchConflictsWithBase).mockReturnValue(true);
    vi.mocked(git.issueCommentBodies).mockReturnValue([
      `${rescueSkipMarker(BRANCH, 'conflicts', TIP)}\nThe stranded-branch rescue skipped …`,
    ]);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded).toEqual([]);
    expect(git.commentOnIssue).not.toHaveBeenCalled();
    expect(logged()).toContainEqual(expect.stringContaining('#301 already told'));
  });

  it('is rescued as before when it merges cleanly and only merged PRs exist', () => {
    // Arrange
    vi.mocked(git.listClosedPrs).mockReturnValue([
      { number: 900, headRefName: BRANCH, mergedAt: '2026-11-20T00:00:00Z' },
      { number: 901, headRefName: 'sandcastle/issue-3011-other', mergedAt: null },
    ]);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded).toEqual([{ id: '301', title: 'old work', branch: BRANCH }]);
    expect(git.commentOnIssue).not.toHaveBeenCalled();
  });

  it('leaves an empty-diff branch to the no-op retirement, never probing staleness', () => {
    // Arrange
    vi.mocked(git.branchDiffIsEmpty).mockReturnValueOnce(true);
    vi.mocked(git.branchConflictsWithBase).mockReturnValue(true);

    // Act
    collectStrandedIssues(new Set(), 1);

    // Assert
    expect(git.markIssueNoOp).toHaveBeenCalledOnce();
    expect(git.branchConflictsWithBase).not.toHaveBeenCalled();
    expect(git.commentOnIssue).not.toHaveBeenCalled();
  });
});
