import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { USAGE, parseArgs, run } from '../cli.mjs';
import { accept, check } from '../commands.mjs';
import { EXIT } from '../policy.mjs';

// The real two start a browser. Only the cases that leave `run` its own command table
// reach these; the rest hand it `fakeCommands`.
vi.mock('../commands.mjs', async (importOriginal) => ({
  ...(await importOriginal()),
  check: vi.fn(),
  accept: vi.fn(),
}));

const CLI = fileURLToPath(new URL('../cli.mjs', import.meta.url));

/** Stand-ins for `commands.mjs`: the CLI's whole job is argv in, exit code out, and the
 *  commands themselves are that module's own suite. */
function fakeCommands(result = { exitCode: EXIT.ok, message: 'clean' }) {
  /** @type {{ name: string, opts: object }[]} */
  const calls = [];

  const record = (name) => async (_deps, opts) => {
    calls.push({ name, opts });
    return result;
  };

  return { calls, check: record('check'), accept: record('accept') };
}

function fakeIo() {
  /** @type {string[]} */
  const out = [];
  /** @type {string[]} */
  const err = [];

  return {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    lines: { out, err },
  };
}

describe('parseArgs', () => {
  it('runs check when no command is named', () => {
    // Arrange & Act
    const parsed = parseArgs([]);

    // Assert
    expect(parsed.command).toBe('check');
  });

  it('still runs check when only a flag is given', () => {
    // Arrange & Act
    const parsed = parseArgs(['--filter', 'button']);

    // Assert
    expect(parsed.command).toBe('check');
  });

  it.each([[['--filter', 'button']], [['check', '--filter=button']]])(
    'reads --filter in either spelling: %j',
    (argv) => {
      // Arrange & Act
      const parsed = parseArgs(argv);

      // Assert
      expect(parsed.filter).toBe('button');
    },
  );

  it.each([
    [['check', '--filter']],
    [['check', '--filter=']],
    [['check', '--filter', '']],
  ])(
    'refuses --filter with no value, rather than capturing the whole corpus: %j',
    (argv) => {
      // Arrange & Act
      const parsed = parseArgs(argv);

      // Assert
      expect(parsed.error).toContain('--filter needs');
    },
  );

  it('refuses a near-miss of --filter, rather than eating the word after it', () => {
    // `--filters button` reading as `--filter button` is the same silent misfire as a
    // dropped flag: the run narrows to whatever the typo swallowed and still exits 0.
    // Arrange & Act
    const parsed = parseArgs(['check', '--filters', 'button']);

    // Assert
    expect(parsed.error).toContain('--filters');
    expect(parsed.filter).toBeUndefined();
  });

  it('reads --allow-host-mismatch as the flag it is', () => {
    // Arrange & Act
    const parsed = parseArgs(['check', '--allow-host-mismatch']);

    // Assert
    expect(parsed.allowHostMismatch).toBe(true);
  });

  it('leaves the mismatch disallowed unless it is asked for', () => {
    // Arrange & Act
    const parsed = parseArgs(['accept']);

    // Assert
    expect(parsed.allowHostMismatch).toBe(false);
  });

  // The last two are on every object's prototype: looked up with `in`, they were
  // commands, and `visual-diff toString` exited 0 having compared nothing.
  it.each(['approve', 'toString', 'constructor'])(
    'refuses the unknown command %s',
    (name) => {
      // Arrange & Act
      const parsed = parseArgs([name]);

      // Assert
      expect(parsed.error).toBe(`unknown command ${name}`);
    },
  );

  it('refuses an unknown flag', () => {
    // Arrange & Act
    const parsed = parseArgs(['check', '--force']);

    // Assert
    expect(parsed.error).toContain('--force');
  });

  it('refuses a second command, which would hide one of the two', () => {
    // Arrange & Act
    const parsed = parseArgs(['check', 'accept']);

    // Assert
    expect(parsed.error).toBeTruthy();
  });
});

describe('run', () => {
  it('dispatches to check by default', async () => {
    // Arrange
    const commands = fakeCommands();

    // Act
    await run([], fakeIo(), commands);

    // Assert
    expect(commands.calls.map((call) => call.name)).toEqual(['check']);
  });

  it('dispatches to accept when it is named', async () => {
    // Arrange
    const commands = fakeCommands();

    // Act
    await run(['accept'], fakeIo(), commands);

    // Assert
    expect(commands.calls.map((call) => call.name)).toEqual(['accept']);
  });

  it('hands --filter and --allow-host-mismatch to the command', async () => {
    // Arrange
    const commands = fakeCommands();

    // Act
    await run(['--filter', 'button', '--allow-host-mismatch'], fakeIo(), commands);

    // Assert
    expect(commands.calls[0].opts).toMatchObject({
      filter: 'button',
      allowHostMismatch: true,
    });
  });

  it.each([EXIT.ok, EXIT.diff, EXIT.broken])('propagates exit code %i', async (code) => {
    // Arrange
    const commands = fakeCommands({ exitCode: code, message: 'done' });

    // Act
    const exitCode = await run([], fakeIo(), commands);

    // Assert
    expect(exitCode).toBe(code);
  });

  it('prints the verdict of a run that produced one to stdout', async () => {
    // Arrange
    const commands = fakeCommands({
      exitCode: EXIT.diff,
      message: '3 variants need review',
    });
    const io = fakeIo();

    // Act
    await run([], io, commands);

    // Assert
    expect(io.lines.out).toEqual(['3 variants need review']);
  });

  it('prints a broken gate to stderr, where a CI log reader looks for it', async () => {
    // Arrange
    const commands = fakeCommands({
      exitCode: EXIT.broken,
      message: 'no Storybook build',
    });
    const io = fakeIo();

    // Act
    await run([], io, commands);

    // Assert
    expect(io.lines.err).toEqual(['no Storybook build']);
    expect(io.lines.out).toEqual([]);
  });

  it('answers an unusable argv with the usage and a broken gate, running nothing', async () => {
    // Arrange
    const commands = fakeCommands();
    const io = fakeIo();

    // Act
    const exitCode = await run(['approve'], io, commands);

    // Assert
    expect(exitCode).toBe(EXIT.broken);
    expect(io.lines.err.join('\n')).toContain(USAGE);
    expect(commands.calls).toEqual([]);
  });

  it('leaves the host mismatch refused when the flag is absent', async () => {
    // Arrange
    const commands = fakeCommands();

    // Act
    await run(['accept'], fakeIo(), commands);

    // Assert
    expect(commands.calls[0].opts).toMatchObject({ allowHostMismatch: false });
  });

  it('prints nothing for a command that has nothing to say', async () => {
    // Arrange
    const io = fakeIo();

    // Act
    await run([], io, fakeCommands({ exitCode: EXIT.ok }));

    // Assert
    expect(io.lines).toEqual({ out: [], err: [] });
  });
});

describe('run, with its own commands and console', () => {
  beforeEach(() => {
    vi.mocked(check).mockResolvedValue({ exitCode: EXIT.ok, message: 'checked' });
    vi.mocked(accept).mockResolvedValue({ exitCode: EXIT.ok, message: 'accepted' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(check).mockReset();
    vi.mocked(accept).mockReset();
  });

  it.each([
    ['check', 'checked\n'],
    ['accept', 'accepted\n'],
  ])('%s runs the command of that name and prints to stdout', async (name, printed) => {
    // Arrange
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

    // Act
    await run([name]);

    // Assert
    expect(stdout.mock.calls).toEqual([[printed]]);
  });
});

describe('the file as a process', () => {
  /** @type {string} */
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'visual diff cli-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  // An argv it refuses, so that a run which starts stops before it captures anything.
  const refused = (script) =>
    spawnSync(process.execPath, [script, '--bogus'], { encoding: 'utf8' });

  it('answers on stderr and exits broken', () => {
    // Arrange & Act
    const result = refused(CLI);

    // Assert
    expect(result.stderr).toContain('unknown option --bogus');
    expect(result.stdout).toBe('');
    expect(result.status).toBe(EXIT.broken);
  });

  it('runs when it is reached through a symlink, as pnpm installs its bin', () => {
    // Arrange
    const link = join(dir, 'src');
    symlinkSync(dirname(CLI), link);

    // Act
    const result = refused(join(link, 'cli.mjs'));

    // Assert
    expect(result.stderr).toContain('unknown option --bogus');
    expect(result.status).toBe(EXIT.broken);
  });
});
