import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';

/**
 * Pastes tile SVGs into a Pen document: each file goes to the clipboard through
 * `pbcopy`, then an AppleScript checks the front document is the `--into` file,
 * escapes twice and sends ⌘V. The script answers with the front document's name
 * when it is another one, and with nothing when it pasted.
 *
 * The script does that at import, with no exports, so each test imports it fresh
 * with `node:fs` reading from an in-memory disk and `node:child_process` recording
 * the commands instead of running them. Nothing touches the clipboard or Pen, and
 * `process.platform` is set per test, so the suite runs the same on Linux CI.
 */
const { disk, exec } = vi.hoisted(() => ({
  disk: new Map<string, string>(),
  exec: vi.fn(),
}));

vi.mock('node:fs', () => ({
  readFileSync: (path: string) => {
    const data = disk.get(path);
    if (data === undefined) throw new Error(`ENOENT: ${path}`);

    return Buffer.from(data);
  },
}));

vi.mock('node:child_process', () => ({ execFileSync: exec }));

const SCRIPT = '../pen/paste-tiles.mjs';
const BADGE = '/tiles/atoms__badge.svg';
const BUTTON = '/tiles/atoms__button.svg';
const BOARD = 'designs/01-atoms.pen';

describe('paste-tiles', () => {
  const argv = process.argv;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  let log: MockInstance<typeof console.log>;
  let error: MockInstance<typeof console.error>;
  let exit: MockInstance<typeof process.exit>;

  const setPlatform = (value: NodeJS.Platform) =>
    Object.defineProperty(process, 'platform', { ...platform, value });

  const runWith = async (...args: string[]) => {
    process.argv = [...argv.slice(0, 1), 'paste-tiles.mjs', ...args];
    vi.resetModules();
    // A variable specifier: the script ships no types, and it is run here, not called.
    await import(/* @vite-ignore */ SCRIPT);
  };
  const run = (...files: string[]) => runWith('--into', BOARD, ...files);
  const USAGE = 'usage: node scripts/pen/paste-tiles.mjs --into <file.pen> <svg>…';

  /** The commands run, in order, each as its program and the input or script it got. */
  const commands = () =>
    exec.mock.calls.map(([program, args]) =>
      program === 'pbcopy'
        ? ['pbcopy', String(args.input)]
        : [program, ...(args as string[])],
    );

  beforeEach(() => {
    disk.clear();
    exec.mockReset();
    exec.mockReturnValue('');
    setPlatform('darwin');
    disk.set(BADGE, '<svg id="badge"/>');
    disk.set(BUTTON, '<svg id="button"/>');
    log = vi.spyOn(console, 'log').mockImplementation(() => {});
    error = vi.spyOn(console, 'error').mockImplementation(() => {});
    exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
  });

  afterEach(() => {
    process.argv = argv;
    Object.defineProperty(process, 'platform', platform);
    vi.restoreAllMocks();
  });

  it('exits 2 off macOS, before touching the clipboard', async () => {
    // Arrange
    setPlatform('linux');

    // Act
    await expect(run(BADGE)).rejects.toThrow('exit 2');

    // Assert
    expect(exit).toHaveBeenCalledWith(2);
    expect(error).toHaveBeenCalledWith(
      'paste-tiles.mjs drives Pen through AppleScript, so it runs on macOS only',
    );
    expect(exec).not.toHaveBeenCalled();
  });

  it.each([
    ['no SVG', ['--into', BOARD]],
    ['no --into', [BADGE]],
    ['an --into that is not a .pen', ['--into', 'designs/01-atoms.png', BADGE]],
  ])('exits 2 with its usage when given %s', async (_case, args) => {
    // Act
    await expect(runWith(...args)).rejects.toThrow('exit 2');

    // Assert
    expect(exit).toHaveBeenCalledWith(2);
    expect(error).toHaveBeenCalledWith(USAGE);
    expect(exec).not.toHaveBeenCalled();
  });

  it("copies each SVG's contents, then pastes it, one file at a time in order", async () => {
    // Act
    await run(BADGE, BUTTON);

    // Assert
    expect(commands().map(([program, input]) => [program, input.slice(0, 18)])).toEqual([
      ['pbcopy', '<svg id="badge"/>'],
      ['osascript', '-e'],
      ['pbcopy', '<svg id="button"/>'],
      ['osascript', '-e'],
    ]);
  });

  it('hands the AppleScript the board by its file name, as Pen titles the window', async () => {
    // Act
    await run(BADGE);

    // Assert
    expect(exec.mock.calls[1]?.[1]?.[2]).toBe('01-atoms.pen');
  });

  it('activates Pen, checks the front document, escapes twice, then sends ⌘V', async () => {
    // Act
    await run(BADGE);

    // Assert
    const script = String(exec.mock.calls[1]?.[1]?.[1]);
    const activate = script.indexOf('tell application "Pen" to activate');
    const check = script.indexOf('if shown is not (item 1 of argv) then return shown');
    const escapes = [...script.matchAll(/key code 53/g)].map((match) => match.index);
    const paste = script.indexOf('keystroke "v" using command down');
    expect(activate).toBeGreaterThanOrEqual(0);
    expect(check).toBeGreaterThan(activate);
    expect(escapes).toHaveLength(2);
    expect(escapes.every((index) => index > check && index < paste)).toBe(true);
  });

  it('reports each file it pasted', async () => {
    // Act
    await run(BADGE, BUTTON);

    // Assert
    expect(log.mock.calls).toEqual([
      ['pasted', BADGE],
      ['pasted', BUTTON],
    ]);
  });

  it('stops when another document is in front, naming it, and reports nothing pasted', async () => {
    // Arrange
    exec.mockImplementation((program: string) =>
      program === 'osascript' ? 'x-census-pages.pen\n' : '',
    );

    // Act
    await expect(run(BADGE, BUTTON)).rejects.toThrow('exit 2');

    // Assert
    expect(error).toHaveBeenCalledWith(
      `paste-tiles.mjs: Pen's front document is x-census-pages.pen, not 01-atoms.pen; nothing pasted from ${BADGE}`,
    );
    expect(log).not.toHaveBeenCalled();
    expect(exec).toHaveBeenCalledTimes(2);
  });

  it('stops at an SVG it cannot read, after pasting the ones before it', async () => {
    // Act
    await expect(run(BADGE, '/tiles/missing.svg', BUTTON)).rejects.toThrow(
      'ENOENT: /tiles/missing.svg',
    );

    // Assert
    expect(log.mock.calls).toEqual([['pasted', BADGE]]);
    expect(exec).toHaveBeenCalledTimes(2);
  });
});
