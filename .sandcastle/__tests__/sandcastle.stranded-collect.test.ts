import { execSync } from 'node:child_process';
import * as git from '../sandcastle-git.mts';
import { NOOP_LABEL, noOpIssueComment } from '../sandcastle-noop-issues.mts';
import { collectStrandedIssues } from '../sandcastle-stranded-branches.mts';

/**
 * Which stranded branches the rescue passes over, and what it deletes when the
 * issue behind one is closed. Real calls into collectStrandedIssues; git and gh
 * are mocked. The hold and stale-branch skips have their own suites beside this.
 */

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));
vi.mock('../sandcastle-git.mts', () => ({
  branchConflictsWithBase: vi.fn(),
  branchDiffIsEmpty: vi.fn(),
  branchHasCommitsAhead: vi.fn(),
  branchHasOpenPr: vi.fn(),
  commentOnIssue: vi.fn(),
  fetchIssue: vi.fn(),
  findWorktreeForBranch: vi.fn(),
  issueCommentBodies: vi.fn(),
  listClosedPrs: vi.fn(),
  listSandcastleBranches: vi.fn(),
  localBranchTip: vi.fn(),
  markIssueNoOp: vi.fn(),
  parseIssueIdFromBranch: vi.fn(
    (branch: string) => /issue-(\d+)/.exec(branch)?.[1] ?? null,
  ),
  worktreeReapBlockerFor: vi.fn(),
}));

const BRANCH = 'sandcastle/issue-12-first';
const OTHER = 'sandcastle/issue-34-second';
const WORKTREE = '/repo/.sandcastle/worktrees/issue 12';
const REMOVE_WORKTREE = `git worktree remove --force "${WORKTREE}"`;
const DELETE_BRANCH = `git branch -D ${BRANCH}`;

function issue(
  overrides: Partial<NonNullable<ReturnType<typeof git.fetchIssue>>> = {},
): ReturnType<typeof git.fetchIssue> {
  return { title: 'a title', state: 'OPEN', labels: [], ...overrides } as ReturnType<
    typeof git.fetchIssue
  >;
}

const commands = () => vi.mocked(execSync).mock.calls.map(([command]) => command);
const lines = (method: 'log' | 'warn') =>
  vi.mocked(console[method]).mock.calls.flat().join('\n');

beforeEach(() => {
  vi.clearAllMocks();
  // Two rescuable branches: a case spoils the first, and the second proves the
  // loop went on to the next branch rather than stopping.
  vi.mocked(git.listSandcastleBranches).mockReturnValue([BRANCH, OTHER]);
  vi.mocked(git.branchHasCommitsAhead).mockReturnValue(true);
  vi.mocked(git.branchHasOpenPr).mockReturnValue(false);
  vi.mocked(git.branchDiffIsEmpty).mockReturnValue(false);
  vi.mocked(git.branchConflictsWithBase).mockReturnValue(false);
  vi.mocked(git.listClosedPrs).mockReturnValue([]);
  vi.mocked(git.issueCommentBodies).mockReturnValue([]);
  vi.mocked(git.localBranchTip).mockReturnValue('abc1234');
  vi.mocked(git.commentOnIssue).mockReturnValue(true);
  vi.mocked(git.markIssueNoOp).mockReturnValue({ commented: true, labeled: true });
  vi.mocked(git.findWorktreeForBranch).mockReturnValue(null);
  vi.mocked(git.worktreeReapBlockerFor).mockReturnValue(null);
  vi.mocked(git.fetchIssue).mockImplementation(() => issue());
  vi.mocked(execSync).mockReturnValue('');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('stranded rescue — the branches it passes over', () => {
  it('leaves a branch already queued this run alone, without asking about it', () => {
    // Arrange
    const queued = new Set([BRANCH]);

    // Act
    const stranded = collectStrandedIssues(queued, 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(git.fetchIssue).not.toHaveBeenCalledWith('12');
  });

  it('leaves a branch with no commits ahead of the base alone', () => {
    // Arrange
    vi.mocked(git.branchHasCommitsAhead).mockImplementation((b) => b !== BRANCH);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(git.fetchIssue).not.toHaveBeenCalledWith('12');
  });

  it('warns about a branch whose name carries no issue number', () => {
    // Arrange
    vi.mocked(git.listSandcastleBranches).mockReturnValue(['sandcastle/scratch', OTHER]);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(lines('warn')).toContain('unparseable name: sandcastle/scratch');
  });

  it('skips a branch whose issue could not be read, and deletes nothing', () => {
    // Arrange — gh failing says nothing about whether the issue is closed.
    vi.mocked(git.fetchIssue).mockImplementation((id) => (id === '12' ? null : issue()));

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(lines('warn')).toContain(`${BRANCH}: gh issue view 12 failed`);
    expect(execSync).not.toHaveBeenCalled();
  });

  it('leaves a branch with an open PR to the merger, even with an empty diff', () => {
    // Arrange
    vi.mocked(git.branchHasOpenPr).mockImplementation((b) => b === BRANCH);
    vi.mocked(git.branchDiffIsEmpty).mockImplementation((b) => b === BRANCH);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(lines('warn')).toContain(`${BRANCH}: already has an open PR`);
    expect(git.markIssueNoOp).not.toHaveBeenCalled();
  });
});

describe('stranded rescue — a closed issue', () => {
  beforeEach(() => {
    vi.mocked(git.fetchIssue).mockImplementation((id) =>
      id === '12' ? issue({ state: 'CLOSED' }) : issue(),
    );
  });

  it('deletes the local branch and does not rescue it', () => {
    // Arrange: the closed issue's branch has no worktree (beforeEach)

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(commands()).toEqual([DELETE_BRANCH]);
    expect(lines('log')).toContain(
      `deleted stale local branch ${BRANCH} (issue #12 is CLOSED)`,
    );
  });

  it('removes the worktree holding the branch first, then the branch', () => {
    // Arrange
    vi.mocked(git.findWorktreeForBranch).mockReturnValue(WORKTREE);

    // Act
    collectStrandedIssues(new Set(), 1);

    // Assert
    expect(git.findWorktreeForBranch).toHaveBeenCalledWith(BRANCH);
    expect(git.worktreeReapBlockerFor).toHaveBeenCalledWith(WORKTREE);
    expect(commands()).toEqual([REMOVE_WORKTREE, DELETE_BRANCH]);
  });

  it('deletes neither when the worktree is not safe to remove', () => {
    // Arrange
    vi.mocked(git.findWorktreeForBranch).mockReturnValue(WORKTREE);
    vi.mocked(git.worktreeReapBlockerFor).mockReturnValue('it has uncommitted changes');

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(execSync).not.toHaveBeenCalled();
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(lines('warn')).toContain(
      `refusing to remove worktree ${WORKTREE}: it has uncommitted changes`,
    );
  });

  it('warns and goes on to the branch when the worktree removal fails', () => {
    // Arrange
    vi.mocked(git.findWorktreeForBranch).mockReturnValue(WORKTREE);
    vi.mocked(execSync).mockImplementationOnce(() => {
      throw new Error('worktree is locked');
    });

    // Act
    collectStrandedIssues(new Set(), 1);

    // Assert
    expect(lines('warn')).toContain(
      `could not remove worktree ${WORKTREE}: worktree is locked`,
    );
    expect(lines('log')).not.toContain('removed stale worktree');
    expect(commands()).toEqual([REMOVE_WORKTREE, DELETE_BRANCH]);
  });

  it('warns and goes on to the next branch when the delete fails', () => {
    // Arrange
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error('branch is checked out');
    });

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(lines('warn')).toContain(
      `could not delete stale branch ${BRANCH} (issue #12 CLOSED): branch is checked out`,
    );
    expect(lines('log')).not.toContain('deleted stale local branch');
  });
});

describe('stranded rescue — an empty diff', () => {
  beforeEach(() => {
    vi.mocked(git.branchDiffIsEmpty).mockImplementation((b) => b === BRANCH);
  });

  it('marks the issue once, stamped with the iteration, and keeps the branch', () => {
    // Arrange
    const iteration = 7;

    // Act
    const stranded = collectStrandedIssues(new Set(), iteration);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(git.markIssueNoOp).toHaveBeenCalledExactlyOnceWith(
      '12',
      noOpIssueComment({ id: '12', branch: BRANCH, iteration, reason: 'empty-diff' }),
    );
    expect(lines('log')).toContain(`comment posted, ${NOOP_LABEL} added`);
    expect(execSync).not.toHaveBeenCalled();
  });

  it('does not mark an issue an earlier run already marked', () => {
    // Arrange
    vi.mocked(git.fetchIssue).mockImplementation(() => issue({ labels: [NOOP_LABEL] }));

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(git.markIssueNoOp).not.toHaveBeenCalled();
    expect(lines('log')).toContain(`#12 already marked ${NOOP_LABEL}`);
  });

  it.each([
    [{ commented: false, labeled: true }, `comment FAILED, ${NOOP_LABEL} added`],
    [{ commented: true, labeled: false }, `comment posted, ${NOOP_LABEL} FAILED`],
  ])('says which half of the mark failed: %o', (marked, expected) => {
    // Arrange
    vi.mocked(git.markIssueNoOp).mockReturnValue(marked);

    // Act
    collectStrandedIssues(new Set(), 1);

    // Assert
    expect(lines('log')).toContain(expected);
  });
});

describe('stranded rescue — a stale branch whose comment could not be posted', () => {
  it('logs the failure and still does not rescue the branch', () => {
    // Arrange
    vi.mocked(git.branchConflictsWithBase).mockImplementation((b) => b === BRANCH);
    vi.mocked(git.commentOnIssue).mockReturnValue(false);

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded.map((ref) => ref.branch)).toEqual([OTHER]);
    expect(lines('warn')).toContain('comment FAILED on #12');
  });
});

describe('stranded rescue — the sc: labels of a rescued issue', () => {
  beforeEach(() => {
    vi.mocked(git.listSandcastleBranches).mockReturnValue([BRANCH]);
  });

  it('carries no overrides key when the issue sets none', () => {
    // Arrange: an open issue with no labels (beforeEach)

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded).toStrictEqual([{ id: '12', title: 'a title', branch: BRANCH }]);
  });

  it('carries the overrides of well-formed labels', () => {
    // Arrange
    vi.mocked(git.fetchIssue).mockReturnValue(
      issue({ labels: ['sc:reviewer:effort:high'] }),
    );

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded[0]?.overrides).toEqual({ reviewer: { effort: 'high' } });
  });

  it('rescues on the default profile, dropping every override, when one label is malformed', () => {
    // Arrange
    vi.mocked(git.fetchIssue).mockReturnValue(
      issue({ labels: ['sc:reviewer:effort:high', 'sc:implementer:effort:huge'] }),
    );

    // Act
    const stranded = collectStrandedIssues(new Set(), 1);

    // Assert
    expect(stranded).toStrictEqual([{ id: '12', title: 'a title', branch: BRANCH }]);
    expect(lines('warn')).toMatch(/#12: ignoring model override label\(s\).*huge/);
  });
});
