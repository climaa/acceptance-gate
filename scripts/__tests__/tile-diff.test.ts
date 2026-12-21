import { execFileSync } from 'node:child_process';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as tileDiff from '../pen/tile-diff.mjs';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));

const { defaultOut, diffGraph, main, meanBrightness, sharedSize } = tileDiff;

describe('sharedSize', () => {
  it('takes the smaller side of each axis, so a taller screenshot is cropped', () => {
    // Arrange
    const tile = { width: 1280, height: 4707 };
    const screenshot = { width: 1248, height: 4709 };

    // Act
    const shared = sharedSize(tile, screenshot);

    // Assert
    expect(shared).toEqual({ width: 1248, height: 4707 });
  });
});

describe('diffGraph', () => {
  it('crops both inputs to one size, which blend refuses to work without', () => {
    // Arrange
    const size = { width: 390, height: 844 };

    // Act
    const graph = diffGraph(size);

    // Assert
    expect(graph.match(/crop=390:844:0:0/g)).toHaveLength(2);
    expect(graph).toContain('blend=all_mode=difference');
  });
});

describe('meanBrightness', () => {
  it('reads the mean out of the metadata ffmpeg prints', () => {
    // Arrange
    const text = 'frame:0\nlavfi.signalstats.YMIN=0\nlavfi.signalstats.YAVG=2.96523\n';

    // Act
    const mean = meanBrightness(text);

    // Assert
    expect(mean).toBe(2.96523);
  });

  it('says it found nothing rather than reporting a perfect zero', () => {
    // Arrange
    const text = 'frame:0\n';

    // Act
    const mean = meanBrightness(text);

    // Assert
    expect(mean).toBeNull();
  });
});

describe('defaultOut', () => {
  it('writes beside the tile, so the tile itself is never overwritten', () => {
    // Arrange
    const tile = '/tmp/tiles/home.png';

    // Act
    const out = defaultOut(tile);

    // Assert
    expect(out).toBe('/tmp/tiles/home.diff.png');
  });
});

/** The command without ffmpeg: what it asks for, what it prints and its exit code. */
describe('main', () => {
  const exec = vi.mocked(execFileSync);
  const stdout = vi.spyOn(process.stdout, 'write');
  const stderr = vi.spyOn(process.stderr, 'write');

  beforeEach(() => {
    exec.mockReset();
    stdout.mockReset().mockReturnValue(true);
    stderr.mockReset().mockReturnValue(true);
  });

  /** Answers ffprobe with a size per file, and ffmpeg's measuring pass with `stats`. */
  function images(sizes: Record<string, string>, stats: string) {
    exec.mockImplementation((command, args = []) => {
      if (command === 'ffprobe') return `${sizes[args.at(-1) ?? '']}\n`;
      return args.includes('-vf') ? stats : '';
    });
  }

  const ffmpegCalls = () =>
    exec.mock.calls.filter(([command]) => command === 'ffmpeg').map(([, args]) => args);

  it('subtracts the shared area, then measures the difference it wrote', () => {
    // Arrange
    images(
      { 'tile.png': '1280x4707', 'shot.png': '1248x4709' },
      'lavfi.signalstats.YAVG=2.96523\n',
    );

    // Act
    const code = main(['tile.png', 'shot.png', 'out.png']);

    // Assert
    const quiet = ['-v', 'error', '-y'];
    const graph = diffGraph({ width: 1248, height: 4707 });
    const filters = 'format=gray,signalstats,metadata=print:file=-';
    expect(code).toBe(0);
    expect(ffmpegCalls()).toEqual([
      [...quiet, '-i', 'tile.png', '-i', 'shot.png', '-filter_complex', graph, 'out.png'],
      [...quiet, '-i', 'out.png', '-vf', filters, '-f', 'null', '-'],
    ]);
    expect(stdout.mock.calls).toEqual([
      [
        'out.png\n' +
          'tile 1280x4707, screenshot 1248x4709, compared 1248x4707\n' +
          'mean difference 2.96523\n',
      ],
    ]);
  });

  it('writes beside the tile when no output is named', () => {
    // Arrange
    images({ 'a/tile.png': '10x10', 'b/shot.png': '10x10' }, '');

    // Act
    main(['a/tile.png', 'b/shot.png']);

    // Assert
    expect(ffmpegCalls()[0]?.at(-1)).toBe('a/tile.diff.png');
  });

  it('prints an unknown mean when ffmpeg measured nothing, and still exits 0', () => {
    // Arrange
    images({ 'tile.png': '10x10', 'shot.png': '10x10' }, 'frame:0\n');

    // Act
    const code = main(['tile.png', 'shot.png']);

    // Assert
    expect(code).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining('mean difference unknown\n'),
    );
  });

  it.each([
    ['no image', []],
    ['a tile alone', ['tile.png']],
  ])('prints its usage and exits 2 given %s, running nothing', (_, argv) => {
    // Arrange & Act
    const code = main(argv);

    // Assert
    expect(code).toBe(2);
    expect(stderr).toHaveBeenCalledWith(expect.stringMatching(/^usage: .*\n$/));
    expect(exec).not.toHaveBeenCalled();
  });

  it('lets a failed ffprobe through, writing no difference', () => {
    // Arrange
    exec.mockImplementation(() => {
      throw new Error('ffprobe: missing.png: No such file');
    });

    // Act
    const run = () => main(['missing.png', 'shot.png']);

    // Assert
    expect(run).toThrow('No such file');
    expect(ffmpegCalls()).toEqual([]);
  });
});
