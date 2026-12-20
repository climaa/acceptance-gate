import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runBuildVerify } from '../sandcastle-build-verify.mts';
import {
  BUILD_VERIFY_COMMAND,
  BUILD_VERIFY_TIMEOUT_MS,
} from '../sandcastle-variables.mts';

/**
 * The build that stands between a branch and its reviewer or the merger. The
 * sandbox is a stand-in whose `exec` the case scripts; the log file is real,
 * written under a scratch directory the process is moved into.
 */

type Sandbox = Parameters<typeof runBuildVerify>[0];
type Exec = (
  command: string,
  options: { onLine: (line: string) => void },
) => Promise<{ exitCode: number; stdout: string; stderr: string }>;

const TURBO_SUMMARY = [
  ' Tasks:    12 successful, 12 total',
  'Cached:    9 cached, 12 total',
];

function sandboxRunning(exec: Exec) {
  const spy = vi.fn<Exec>(exec);
  return { exec: spy, sandbox: { exec: spy } as unknown as Sandbox };
}

function sandboxPrinting(lines: string[], result: { exitCode: number; stderr?: string }) {
  return sandboxRunning(async (_command, { onLine }) => {
    lines.forEach((line) => onLine(line));
    return { stdout: '', stderr: '', ...result };
  });
}

describe('runBuildVerify', () => {
  const startedIn = process.cwd();
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-build-verify-'));
    process.chdir(dir);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    process.chdir(startedIn);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const readLog = (label: string) =>
    fs.readFileSync(
      path.join(dir, '.sandcastle', 'logs', `build-verify-${label}.log`),
      'utf8',
    );

  it('passes a build that exits 0, with the streamed output and turbo’s counts', async () => {
    // Arrange
    const { exec, sandbox } = sandboxPrinting(TURBO_SUMMARY, { exitCode: 0 });

    // Act
    const result = await runBuildVerify(sandbox, '42');

    // Assert
    expect(result).toEqual({
      passed: true,
      stdout: TURBO_SUMMARY.join('\n'),
      stats: { successful: 12, total: 12, cached: 9 },
    });
    expect(exec.mock.calls.map(([command]) => command)).toEqual([BUILD_VERIFY_COMMAND]);
  });

  it('fails a build on its exit code, even when turbo’s summary looks complete', async () => {
    // Arrange
    const { sandbox } = sandboxPrinting(TURBO_SUMMARY, { exitCode: 1 });

    // Act
    const result = await runBuildVerify(sandbox, '42');

    // Assert
    expect(result.passed).toBe(false);
  });

  it('logs stdout alone when the build wrote nothing to stderr', async () => {
    // Arrange
    const { sandbox } = sandboxPrinting(['one', 'two'], { exitCode: 0 });

    // Act
    await runBuildVerify(sandbox, 'rescued-42');

    // Assert
    expect(readLog('rescued-42')).toBe('one\ntwo');
  });

  it('logs stderr under its own heading, and leaves it out of the returned stdout', async () => {
    // Arrange
    const { sandbox } = sandboxPrinting(['one'], { exitCode: 1, stderr: 'boom' });

    // Act
    const result = await runBuildVerify(sandbox, '42');

    // Assert
    expect(readLog('42')).toBe('one\n--- stderr ---\nboom');
    expect(result.stdout).toBe('one');
  });

  it.each(['../../escape', 'a/b', 'a.b', '', '42\n'])(
    'refuses %j as a log label before it builds anything',
    async (label) => {
      // Arrange
      const { exec, sandbox } = sandboxPrinting([], { exitCode: 0 });

      // Act
      const run = runBuildVerify(sandbox, label);

      // Assert
      await expect(run).rejects.toThrow(
        `refusing unsafe log label ${JSON.stringify(label)}`,
      );
      expect(exec).not.toHaveBeenCalled();
      expect(fs.readdirSync(dir)).toEqual([]);
    },
  );

  it('rejects with the sandbox’s own error when the build cannot run', async () => {
    // Arrange
    const { sandbox } = sandboxRunning(() => Promise.reject(new Error('container gone')));

    // Act
    const run = runBuildVerify(sandbox, '42');

    // Assert
    await expect(run).rejects.toThrow('container gone');
  });

  it('gives up on a build still running at the limit, and not before', async () => {
    // Arrange
    vi.useFakeTimers();
    const { sandbox } = sandboxRunning(() => new Promise(() => {}));
    const settled = vi.fn<(error: Error) => void>();
    void runBuildVerify(sandbox, '42').catch(settled);

    // Act
    await vi.advanceTimersByTimeAsync(BUILD_VERIFY_TIMEOUT_MS - 1);
    const callsBeforeTheLimit = settled.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);

    // Assert
    expect(callsBeforeTheLimit).toBe(0);
    expect(settled).toHaveBeenCalledExactlyOnceWith(
      new Error(`pnpm build exceeded ${BUILD_VERIFY_TIMEOUT_MS}ms`),
    );
  });

  it('keeps what a build printed before it ran out of time, and says why it stopped', async () => {
    // Arrange
    vi.useFakeTimers();
    const { sandbox } = sandboxRunning((_command, { onLine }) => {
      onLine('compiling blog');
      onLine('still compiling blog');
      return new Promise(() => {});
    });
    const run = runBuildVerify(sandbox, '42').catch(() => {});

    // Act
    await vi.advanceTimersByTimeAsync(BUILD_VERIFY_TIMEOUT_MS);
    await run;

    // Assert
    expect(readLog('42')).toBe(
      'compiling blog\nstill compiling blog\n--- build did not finish ---\n' +
        `pnpm build exceeded ${BUILD_VERIFY_TIMEOUT_MS}ms`,
    );
  });

  it('keeps what a build printed before its sandbox failed', async () => {
    // Arrange
    const { sandbox } = sandboxRunning((_command, { onLine }) => {
      onLine('compiling blog');
      return Promise.reject(new Error('container gone'));
    });

    // Act
    await runBuildVerify(sandbox, '42').catch(() => {});

    // Assert
    expect(readLog('42')).toBe(
      'compiling blog\n--- build did not finish ---\ncontainer gone',
    );
  });

  it('reports why the build stopped, not that its log could not be written', async () => {
    // Arrange: a file where the log directory goes.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fs.writeFileSync(path.join(dir, '.sandcastle'), '');
    const { sandbox } = sandboxRunning(() => Promise.reject(new Error('container gone')));

    // Act
    const run = runBuildVerify(sandbox, '42');

    // Assert
    await expect(run).rejects.toThrow('container gone');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('could not write the build-verify log for 42'),
    );
  });
});
