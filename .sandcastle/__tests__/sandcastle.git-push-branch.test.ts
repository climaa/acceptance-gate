import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pushBranch } from '../sandcastle-git.mts';

/**
 * pushBranch's process handling, with the gated push replaced by a script the
 * case writes: the real one would run the gate and push to origin.
 */

const gatedPush = vi.hoisted(() => ({ script: '' }));

vi.mock('../sandcastle-config.mts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sandcastle-config.mts')>()),
  get GATED_PUSH() {
    return gatedPush.script;
  },
}));

const BRANCH = 'sandcastle/issue-7-the-thing';

describe('pushBranch', () => {
  const { execPath } = process;
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-push-'));
    gatedPush.script = path.join(dir, 'push.mjs');
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  });

  afterEach(() => {
    process.execPath = execPath;
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const pushRuns = (source: string) => fs.writeFileSync(gatedPush.script, source);

  it('pushes the branch to origin and reports it landed', async () => {
    // Arrange
    pushRuns('console.log(process.argv.slice(2).join(" "));');

    // Act
    const result = await pushBranch(BRANCH);

    // Assert
    expect(result).toEqual({ ok: true, output: `origin ${BRANCH}\n` });
  });

  it('keeps and echoes what both streams said when the push is refused', async () => {
    // Arrange
    pushRuns(
      'console.log("gate log"); console.error("✗ gate (fast) — lint"); process.exitCode = 1;',
    );

    // Act
    const result = await pushBranch(BRANCH);

    // Assert
    expect(result.ok).toBe(false);
    expect(result.output).toContain('gate log\n');
    expect(result.output).toContain('✗ gate (fast) — lint\n');
    expect(process.stdout.write).toHaveBeenCalledWith(Buffer.from('gate log\n'));
    expect(process.stderr.write).toHaveBeenCalledWith(
      Buffer.from('✗ gate (fast) — lint\n'),
    );
  });

  it('drops the start of a long log, never the summary that closes it', async () => {
    // Arrange
    pushRuns(
      'process.stdout.write("first line\\n" + "x".repeat(300_000) + "\\n✗ gate (fast) — lint\\n");' +
        'process.exitCode = 1;',
    );

    // Act
    const { output } = await pushBranch(BRANCH);

    // Assert
    expect(output).toHaveLength(200_000);
    expect(output).not.toContain('first line');
    expect(output.endsWith('\n✗ gate (fast) — lint\n')).toBe(true);
  });

  it('reports a push killed by a signal as failed', async () => {
    // Arrange
    pushRuns('process.kill(process.pid, "SIGKILL");');

    // Act
    const result = await pushBranch(BRANCH);

    // Assert
    expect(result.ok).toBe(false);
  });

  it('resolves as a failed push, never rejects, when the process cannot start', async () => {
    // Arrange
    process.execPath = path.join(dir, 'no-such-node');

    // Act
    const result = await pushBranch(BRANCH);

    // Assert
    expect(result).toEqual({ ok: false, output: expect.stringContaining('ENOENT') });
  });
});
