import { isDocsOnlyDiff, runBuildVerify } from '../sandcastle-build-verify.mts';
import { verifyStrandedBranches } from '../sandcastle-stranded-branches.mts';
import { createWorktreeSandbox } from '../sandcastle-worktree-sandbox.mts';

/**
 * Which rescued branches reach the merger. Real calls into
 * verifyStrandedBranches; the sandbox and the build are mocked, so no case
 * starts Docker.
 */

vi.mock('../sandcastle-git.mts', () => ({}));
vi.mock('../sandcastle-build-verify.mts', () => ({
  isDocsOnlyDiff: vi.fn(),
  runBuildVerify: vi.fn(),
}));
vi.mock('../sandcastle-worktree-sandbox.mts', () => ({ createWorktreeSandbox: vi.fn() }));

type Sandbox = Awaited<ReturnType<typeof createWorktreeSandbox>>;

const FIRST = { id: '12', title: 'first', branch: 'sandcastle/issue-12-first' };
const SECOND = { id: '34', title: 'second', branch: 'sandcastle/issue-34-second' };
const PASSED = { passed: true, stdout: '', stats: null };

const close = vi.fn<() => Promise<void>>();
const sandbox = { close } as unknown as Sandbox;
const lines = (method: 'log' | 'warn') =>
  vi.mocked(console[method]).mock.calls.flat().join('\n');

beforeEach(() => {
  vi.clearAllMocks();
  close.mockResolvedValue(undefined);
  vi.mocked(isDocsOnlyDiff).mockReturnValue(false);
  vi.mocked(createWorktreeSandbox).mockResolvedValue(sandbox);
  vi.mocked(runBuildVerify).mockResolvedValue(PASSED);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('verifyStrandedBranches', () => {
  it('returns every branch whose build passes, each built in its own closed sandbox', async () => {
    // Arrange
    const { signal } = new AbortController();

    // Act
    const verified = await verifyStrandedBranches([FIRST, SECOND], signal);

    // Assert
    expect(verified).toEqual([FIRST, SECOND]);
    expect(vi.mocked(createWorktreeSandbox).mock.calls).toEqual([
      [FIRST.branch],
      [SECOND.branch],
    ]);
    expect(vi.mocked(runBuildVerify).mock.calls).toEqual([
      [sandbox, 'rescued-12'],
      [sandbox, 'rescued-34'],
    ]);
    expect(close).toHaveBeenCalledTimes(2);
    expect(lines('log')).not.toContain('stay stranded');
  });

  it('passes a docs-only branch without starting a sandbox', async () => {
    // Arrange
    vi.mocked(isDocsOnlyDiff).mockReturnValue(true);

    // Act
    const verified = await verifyStrandedBranches([FIRST], new AbortController().signal);

    // Assert
    expect(verified).toEqual([FIRST]);
    expect(isDocsOnlyDiff).toHaveBeenCalledWith(FIRST.branch);
    expect(createWorktreeSandbox).not.toHaveBeenCalled();
  });

  it('keeps a failing build from the merger, logs its last 50 lines and closes the sandbox', async () => {
    // Arrange
    const stdout = Array.from({ length: 60 }, (_, i) => `line ${i + 1}.`).join('\n');
    vi.mocked(runBuildVerify).mockResolvedValueOnce({
      passed: false,
      stdout,
      stats: null,
    });

    // Act
    const verified = await verifyStrandedBranches(
      [FIRST, SECOND],
      new AbortController().signal,
    );

    // Assert
    expect(verified).toEqual([SECOND]);
    expect(lines('warn')).toContain(`${FIRST.branch} (#12) FAILED build-verify`);
    expect(lines('warn')).toContain('--- last 50 lines ---\nline 11.\n');
    expect(lines('warn')).toContain('line 60.');
    expect(close).toHaveBeenCalledTimes(2);
    expect(lines('log')).toContain('1 rescued branch(es) failed build-verify');
  });

  it('keeps a branch whose build errors from the merger, and closes its sandbox', async () => {
    // Arrange
    vi.mocked(runBuildVerify).mockRejectedValueOnce(new Error('pnpm build exceeded'));

    // Act
    const verified = await verifyStrandedBranches(
      [FIRST, SECOND],
      new AbortController().signal,
    );

    // Assert
    expect(verified).toEqual([SECOND]);
    expect(lines('warn')).toContain('build-verify errored (pnpm build exceeded)');
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('keeps a branch whose sandbox cannot be created from the merger', async () => {
    // Arrange
    vi.mocked(createWorktreeSandbox).mockRejectedValueOnce(new Error('docker is down'));

    // Act
    const verified = await verifyStrandedBranches(
      [FIRST, SECOND],
      new AbortController().signal,
    );

    // Assert
    expect(verified).toEqual([SECOND]);
    expect(lines('warn')).toContain(
      'could not create sandbox for build-verify (docker is down)',
    );
    expect(runBuildVerify).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a passing build', PASSED, [FIRST, SECOND]],
    ['a failing build', { ...PASSED, passed: false }, [SECOND]],
  ])(
    'keeps the verdict of %s, and goes on, when its sandbox does not close',
    async (_label, result, expected) => {
      // Arrange
      vi.mocked(runBuildVerify).mockResolvedValueOnce(result);
      close.mockRejectedValueOnce(new Error('container is gone'));

      // Act
      const verified = await verifyStrandedBranches(
        [FIRST, SECOND],
        new AbortController().signal,
      );

      // Assert
      expect(verified).toEqual(expected);
      expect(lines('warn')).toContain(
        `${FIRST.branch} (#12): could not close its build-verify sandbox (container is gone)`,
      );
    },
  );

  it('starts no sandbox once the run is aborted, and rejects with the reason', async () => {
    // Arrange
    const controller = new AbortController();
    vi.mocked(runBuildVerify).mockImplementationOnce(async () => {
      controller.abort(new Error('shutting down'));
      return PASSED;
    });

    // Act
    const verifying = verifyStrandedBranches([FIRST, SECOND], controller.signal);

    // Assert
    await expect(verifying).rejects.toThrow('shutting down');
    expect(createWorktreeSandbox).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
