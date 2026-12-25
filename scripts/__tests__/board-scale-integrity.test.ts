import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { plannedVariants } from '../board-integrity/join.mjs';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { PATHS } from '../../packages/visual-diff/src/policy.mjs';

/**
 * The boards check as a command: what it reads from a repository, what it prints and
 * how it exits. The rules it runs have their own suites (board-integrity.test.ts,
 * board-tokens.test.ts); here each is seen only as far as the command wires it in.
 *
 * The command runs at import when it is the process's entry, so each test imports it
 * fresh as one, with the repository's root moved to a scratch repository that holds
 * two boards, their exports and one story. What the project answers for itself is
 * fixed, because every repository of the family runs this same file.
 */
const SCRIPT = resolve(__dirname, '..', 'board-scale-integrity.mjs');

const m = vi.hoisted(() => ({ root: '' }));

vi.mock('../board-integrity/files.mjs', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  get ROOT() {
    return m.root;
  },
}));

vi.mock('../board-integrity/project.mjs', () => ({
  TOKEN_SHEET: 'tokens.css',
  BASE_THEME: {},
  COLOUR_PREFIX: '',
  HOLD_SIZES: false,
  ONE_SIDED_COLOURS: {},
}));

class Exit extends Error {
  constructor(readonly code: unknown) {
    super(`exit ${String(code)}`);
  }
}

const HEADING =
  '✗ the design boards disagree with their exports, tokens.css or Storybook:';
const STORY = 'atoms-badge--accent';
const OTHER = 'atoms-badge--neutral';

/** One build's index.json, listing one story per id. */
const indexOf = (...ids: string[]) =>
  JSON.stringify({
    v: 5,
    entries: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          type: 'story',
          id,
          title: id,
          name: id,
          importPath: './packages/ui/src/atoms/Badge/Badge.stories.tsx',
          tags: [],
        },
      ]),
    ),
  });

const KEYS: string[] = plannedVariants([indexOf(STORY)]).map(
  ({ key }: { key: string }) => key,
);
const TILE = KEYS[0] as string;

const VARIABLES = { bg: { type: 'color', value: '#ede6d6' } };

const board = (stem: string, tiles: string[] = [], variables: object = VARIABLES) =>
  JSON.stringify({
    children: [
      {
        name: `${stem} — Board`,
        children: tiles.map((name) => ({ name, reusable: true, children: [] })),
      },
    ],
    variables,
  });

/** As much of a PNG as the check reads: a signature, then IHDR with the size. */
function png(width: number, height: number) {
  const header = Buffer.alloc(24);
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);

  return header;
}

const sidecar = (width: number, height: number, scale: number) =>
  JSON.stringify({ width, height, scale });

const tileMap = (rects: Record<string, number[]>, scale = 2) =>
  JSON.stringify({ scale, tiles: rects });

/** Every tile at one rectangle, but for the ones `moved`. */
const rects = (moved: Record<string, number[]> = {}) => ({
  ...Object.fromEntries(KEYS.map((key) => [key, [0, 0, 20, 10]])),
  ...moved,
});

const EXPORTS = 'designs/exports';
const [MAIN_BUILD, ...OTHER_BUILDS] = (PATHS.storybookStatics as string[]).map(
  (dir) => `${dir}/index.json`,
) as [string, ...string[]];

type Files = Record<string, string | Buffer>;

/** A repository where everything agrees: both boards are 200 × 100 PNGs of a
 *  100 × 50 board at scale 2, and 01-atoms draws every variant of the one story. */
const SOUND: Files = {
  'tokens.css':
    ":root { --color-bg: #ede6d6; }\n[data-theme='dark'] { --color-bg: #ede6d6; }\n",
  'designs/00-foundations.pen': board('00-foundations'),
  'designs/01-atoms.pen': board('01-atoms', KEYS),
  [`${EXPORTS}/00-foundations.png`]: png(200, 100),
  [`${EXPORTS}/00-foundations.json`]: sidecar(100, 50, 2),
  [`${EXPORTS}/01-atoms.png`]: png(200, 100),
  [`${EXPORTS}/01-atoms.json`]: sidecar(100, 50, 2),
  [`${EXPORTS}/01-atoms.tiles.json`]: tileMap(rects()),
};

const BUILDS: Files = {
  [MAIN_BUILD]: indexOf(STORY),
  ...Object.fromEntries(OTHER_BUILDS.map((path) => [path, indexOf()])),
};

function write(files: Files) {
  for (const [name, content] of Object.entries(files)) {
    const path = join(m.root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}

/** The sound repository with `changes` tracked over it and `without` left out, then
 *  the Storybook builds, which git never tracks. */
function repo(changes: Files = {}, { without = [] as string[], builds = BUILDS } = {}) {
  write({ '.gitignore': 'storybook-static/\n', ...SOUND, ...changes });
  for (const name of without) rmSync(join(m.root, name));
  execFileSync('git', ['add', '.'], { cwd: m.root });
  write(builds);
}

describe('board-scale-integrity', () => {
  const { argv, exitCode } = process;
  let log: MockInstance<typeof console.log>;
  let error: MockInstance<typeof console.error>;

  beforeEach(() => {
    m.root = mkdtempSync(join(tmpdir(), 'board-entry-'));
    execFileSync('git', ['init', '-q'], { cwd: m.root });
    vi.resetModules();
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Exit(code);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.argv = argv;
    process.exitCode = exitCode;
    rmSync(m.root, { recursive: true, force: true });
  });

  const printed = (spy: MockInstance) => spy.mock.calls.map(([line]) => String(line));

  /** Runs the command; the exit code it asked for, or undefined when it just ended. */
  async function run(...args: string[]): Promise<unknown> {
    process.argv = ['node', SCRIPT, ...args];
    try {
      // @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
      await import('../board-scale-integrity.mjs');
    } catch (thrown) {
      if (thrown instanceof Exit) return thrown.code;
      throw thrown;
    }
    return undefined;
  }

  /** The problems a failed run named, without the lines around them. */
  async function problemsOf(): Promise<string[]> {
    expect(await run()).toBe(1);
    expect(printed(log)).toEqual([]);
    const lines = printed(error);
    expect(lines[0]).toBe(HEADING);
    expect(lines.at(-1)).toContain('See designs/STANDARD.md');

    return lines.slice(1, -1).map((line) => line.trim());
  }

  describe('the whole check', () => {
    it('passes a repository where everything agrees, and counts what it read', async () => {
      // Arrange
      repo();

      // Act
      const code = await run();

      // Assert
      expect(printed(error)).toEqual([]);
      expect(code).toBeUndefined();
      expect(printed(log)).toEqual([
        '✓ design boards OK — 2 board files, 1 tile maps, every planned variant drawn once.',
      ]);
    });

    it('does nothing when another module imports it', async () => {
      // Arrange
      repo({}, { without: ['designs/00-foundations.pen'] });
      process.argv = ['node', join(m.root, 'other.mjs')];

      // Act
      // @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
      await import('../board-scale-integrity.mjs');

      // Assert
      expect(printed(log)).toEqual([]);
      expect(printed(error)).toEqual([]);
    });

    it('names every problem of one run, not only the first rule’s', async () => {
      // Arrange
      repo(
        {
          'designs/01-atoms.pen': board('01-atoms', KEYS, { bg: { type: 'string' } }),
          'tokens.css':
            ":root { --color-bg: #000000; }\n[data-theme='dark'] { --color-bg: #ede6d6; }\n",
          [`${EXPORTS}/00-foundations.json`]: sidecar(100, 50, 3),
          [`${EXPORTS}/x-gone.png`]: png(200, 100),
          [`${EXPORTS}/x-gone.json`]: sidecar(100, 50, 2),
        },
        { builds: { ...BUILDS, [MAIN_BUILD]: indexOf(STORY, OTHER) } },
      );

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        'exports/x-gone.png has no designs/x-gone.pen it was exported from',
        '00-foundations.png is 200 px width, but 00-foundations.json says 100 × 3 = 300',
        '00-foundations.png is 100 px height, but 00-foundations.json says 50 × 3 = 150',
        "01-atoms.pen's variables differ from 00-foundations.pen's: run `pnpm boards:sync`",
        '00-foundations.pen: bg is #ede6d6 in light, but tokens.css says --color-bg is #000000',
        ...KEYS.map(() => expect.stringContaining(`${OTHER} (`)),
      ]);
    });

    it('refuses a board and an export git does not track', async () => {
      // Arrange
      repo();
      write({
        'designs/x-new.pen': board('x-new'),
        [`${EXPORTS}/x-new.png`]: png(1, 1),
      });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        expect.stringMatching(/^designs\/x-new\.pen is not tracked: `git add` it/),
        expect.stringMatching(
          /^designs\/exports\/x-new\.png is not tracked: `git add` it/,
        ),
      ]);
    });

    it('names a board that is not JSON', async () => {
      // Arrange
      repo({ 'designs/00-foundations.pen': '{ nope' });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        expect.stringMatching(/^designs\/00-foundations\.pen is not readable JSON \(/),
        "designs/00-foundations.pen is missing: it is the variables' source",
      ]);
    });

    it('names a board whose frame is not named for its file', async () => {
      // Arrange
      repo({ 'designs/00-foundations.pen': board('09-other') });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        'designs/00-foundations.pen must hold one board, named "00-foundations — <title>"; it holds 09-other',
      ]);
    });

    it('asks nothing of a raw size in a project that does not hold them', async () => {
      // Arrange
      const drawn = JSON.parse(board('01-atoms', KEYS));
      drawn.children[0].children[0].children = [{ name: 'Label', fontSize: 14 }];
      repo({ 'designs/01-atoms.pen': JSON.stringify(drawn) });

      // Act
      const code = await run();

      // Assert
      expect(code).toBeUndefined();
    });

    it('names a raw colour drawn inside a tile', async () => {
      // Arrange
      const drawn = JSON.parse(board('01-atoms', KEYS));
      drawn.children[0].children[0].children = [{ name: 'Label', fill: '#ff0000' }];
      repo({ 'designs/01-atoms.pen': JSON.stringify(drawn) });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        expect.stringContaining(`01-atoms › ${TILE} › Label has a raw fill #ff0000`),
      ]);
    });
  });

  describe('each PNG against its sidecar', () => {
    it.each([
      ['a pixel over', png(201, 101)],
      ['a pixel under', png(199, 99)],
    ])('allows the pixel the exporter rounds to: %s', async (_name, image) => {
      // Arrange
      repo({ [`${EXPORTS}/00-foundations.png`]: image });

      // Act
      const code = await run();

      // Assert
      expect(code).toBeUndefined();
    });

    it.each([
      ['width', png(202, 100), '202 px width', '100 × 2 = 200'],
      ['height', png(200, 98), '98 px height', '50 × 2 = 100'],
    ])(
      'names the %s alone when only it is two pixels off',
      async (_side, image, is, says) => {
        // Arrange
        repo({ [`${EXPORTS}/00-foundations.png`]: image });

        // Act
        const problems = await problemsOf();

        // Assert
        expect(problems).toEqual([
          `00-foundations.png is ${is}, but 00-foundations.json says ${says}`,
        ]);
      },
    );

    it('names a PNG with no sidecar, and still checks the ones after it', async () => {
      // Arrange
      repo(
        { [`${EXPORTS}/01-atoms.png`]: png(300, 100) },
        { without: [`${EXPORTS}/00-foundations.json`] },
      );

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        '00-foundations.png has no readable 00-foundations.json beside it',
        '01-atoms.png is 300 px width, but 01-atoms.json says 100 × 2 = 200',
      ]);
    });

    it.each([
      ['nothing', {}, 'width, height, scale'],
      ['no scale', { width: 100, height: 50 }, 'scale'],
      ['a width of zero', { width: 0, height: 50, scale: 2 }, 'width'],
      ['a height that is no number', { width: 100, height: 'tall', scale: 2 }, 'height'],
    ])(
      'names a sidecar that states %s, and still checks the ones after it',
      async (_name, stated, missing) => {
        // Arrange
        repo({
          [`${EXPORTS}/00-foundations.json`]: JSON.stringify(stated),
          [`${EXPORTS}/01-atoms.png`]: png(300, 100),
        });

        // Act
        const problems = await problemsOf();

        // Assert
        expect(problems).toEqual([
          `00-foundations.json states no usable ${missing}: export the board again`,
          '01-atoms.png is 300 px width, but 01-atoms.json says 100 × 2 = 200',
        ]);
      },
    );

    it('leaves alone an image that is no board’s', async () => {
      // Arrange
      repo({ [`${EXPORTS}/preview.png`]: png(1, 1) });

      // Act
      const code = await run();

      // Assert
      expect(code).toBeUndefined();
    });
  });

  describe('each tile map against its board', () => {
    it('names a map measured at another scale than its PNG', async () => {
      // Arrange
      repo({ [`${EXPORTS}/01-atoms.tiles.json`]: tileMap(rects(), 1.5) });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        '01-atoms.tiles.json was measured at scale 1.5, but 01-atoms.png is exported at 2: export the boards again',
      ]);
    });

    it('allows a tile that fills the PNG to its edges', async () => {
      // Arrange
      repo({
        [`${EXPORTS}/01-atoms.tiles.json`]: tileMap(rects({ [TILE]: [0, 0, 200, 100] })),
      });

      // Act
      const code = await run();

      // Assert
      expect(code).toBeUndefined();
    });

    it.each([
      ['left', [-1, 0, 20, 10]],
      ['top', [0, -1, 20, 10]],
      ['right', [181, 0, 20, 10]],
      ['bottom', [0, 91, 20, 10]],
    ])('names a tile one pixel past the %s edge', async (_edge, rect) => {
      // Arrange
      repo({ [`${EXPORTS}/01-atoms.tiles.json`]: tileMap(rects({ [TILE]: rect })) });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        `01-atoms.tiles.json: the ${TILE} tile lies outside 01-atoms.png`,
      ]);
    });

    it('names a map whose board has no export, and still checks the ones after it', async () => {
      // Arrange
      repo({
        [`${EXPORTS}/00-gone.tiles.json`]: tileMap({}),
        [`${EXPORTS}/01-atoms.tiles.json`]: tileMap(rects(), 1.5),
      });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual([
        '00-gone.tiles.json has no readable 00-gone.png and 00-gone.json beside it',
        expect.stringContaining('01-atoms.tiles.json was measured at scale 1.5'),
      ]);
    });

    it('names every tile of a tier board that has no map', async () => {
      // Arrange
      repo({}, { without: [`${EXPORTS}/01-atoms.tiles.json`] });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual(
        KEYS.map(
          (key) =>
            `01-atoms.pen draws ${key}, which 01-atoms.tiles.json lacks: export 01-atoms.pen again`,
        ),
      );
    });

    it('asks no map of a board that is no tier’s', async () => {
      // Arrange
      repo({
        'designs/x-flows.pen': board('x-flows', [TILE]),
        [`${EXPORTS}/x-flows.png`]: png(200, 100),
        [`${EXPORTS}/x-flows.json`]: sidecar(100, 50, 2),
      });

      // Act
      const code = await run();

      // Assert
      expect(code).toBeUndefined();
    });
  });

  describe('the join with Storybook', () => {
    it('says which build is missing instead of joining against nothing', async () => {
      // Arrange
      repo({}, { builds: {} });

      // Act
      const problems = await problemsOf();

      // Assert
      expect(problems).toEqual(
        [MAIN_BUILD, ...OTHER_BUILDS].map(
          (path) =>
            `no Storybook build at ${join(m.root, path)}: run \`pnpm turbo run boards:check\`, which builds it first`,
        ),
      );
    });

    it.each(['shared-stories', 'undrawn-stories'])(
      'asks no tile of a story listed in %s.json',
      async (list) => {
        // Arrange
        repo(
          { [`designs/${list}.json`]: JSON.stringify({ stories: [OTHER] }) },
          { builds: { ...BUILDS, [MAIN_BUILD]: indexOf(STORY, OTHER) } },
        );

        // Act
        const code = await run();

        // Assert
        expect(code).toBeUndefined();
      },
    );

    it('allows the tiles of a story listed in drawn-ahead-stories.json', async () => {
      // Arrange
      repo(
        { 'designs/drawn-ahead-stories.json': JSON.stringify({ stories: [STORY] }) },
        {
          builds: { ...BUILDS, [MAIN_BUILD]: indexOf(OTHER) },
        },
      );
      write({ 'designs/undrawn-stories.json': JSON.stringify({ stories: [OTHER] }) });

      // Act
      const code = await run();

      // Assert
      expect(code).toBeUndefined();
    });
  });

  describe('--rules-only', () => {
    it('prints a line per board and passes, with no export and no Storybook build', async () => {
      // Arrange
      const exports = Object.keys(SOUND).filter((name) => name.startsWith(EXPORTS));
      repo({}, { without: exports, builds: {} });

      // Act
      const code = await run('--rules-only');

      // Assert
      expect(code).toBeUndefined();
      expect(process.exitCode).toBe(0);
      expect(printed(log)).toEqual([
        expect.stringMatching(/^ok {3}00-foundations\.pen /),
        expect.stringMatching(/^ok {3}01-atoms\.pen /),
      ]);
    });

    it('fails through the exit code, so the lines are written first', async () => {
      // Arrange
      repo({ 'designs/01-atoms.pen': board('02-molecules') });

      // Act
      const code = await run('--rules-only');

      // Assert
      expect(code).toBeUndefined();
      expect(process.exitCode).toBe(1);
      expect(printed(log)).toContainEqual(expect.stringMatching(/^FAIL 01-atoms\.pen /));
    });
  });

  describe('--print-stories', () => {
    it('prints each planned story once, sorted, as a child’s shared list', async () => {
      // Arrange
      repo({}, { builds: { ...BUILDS, [MAIN_BUILD]: indexOf(OTHER, STORY) } });

      // Act
      const code = await run('--print-stories');

      // Assert
      expect(code).toBeUndefined();
      expect(JSON.parse(printed(log).join('\n'))).toEqual({
        from: 'climaa/acceptance-gate',
        stories: [STORY, OTHER],
      });
    });
  });
});
