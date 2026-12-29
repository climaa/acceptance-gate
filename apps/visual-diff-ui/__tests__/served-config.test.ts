import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { tierBoards } from '../lib/comparison';
import { asBoard, BOARDS, boardLabel, isBoard, tierStem } from '../lib/served-config';
import {
  CONFIG_FILE,
  DIFFER_SUBPATHS,
  readServedConfig,
  servedConfigEnv,
  type ServedConfigFile,
} from '../scripts/served-config.mjs';

/**
 * The served repository's `visual-diff.config.json`: checked at build, inlined, and
 * read by the shot view's picker and the designs route alike. The parent's own file
 * is held to the constants it replaced, so the parent serves itself through the
 * same config a child will, with no special case (FR-V2).
 */

const REPO_ROOT = path.resolve(process.cwd(), '..', '..');
const temporaryDirs: string[] = [];

afterAll(() => {
  for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** The constants the config replaced, spelled out: `DESIGN_BOARDS` in order,
 *  `BOARD_LABELS` and `TIER_STEMS` as they stood before step 4b. */
const BEFORE_BOARDS: readonly (readonly [string, string])[] = [
  // Paged since, in the config alone: each exported below 1× as one board.
  ['01-atoms-1', 'atoms 1'],
  ['01-atoms-2', 'atoms 2'],
  ['02-molecules-1', 'molecules 1'],
  ['02-molecules-2', 'molecules 2'],
  ['02-molecules-3', 'molecules 3'],
  ['03-organisms-1', 'organisms 1'],
  ['03-organisms-2', 'organisms 2'],
  ['03-organisms-3', 'organisms 3'],
  ['04-templates', 'templates'],
  ['05-screens-visual-diff-ui-1', 'screens 1'],
  ['05-screens-visual-diff-ui-2', 'screens 2'],
  ['05-screens-visual-diff-ui-3', 'screens 3'],
  ['05-screens-visual-diff-ui-4', 'screens 4'],
  // Added since, in the config alone: the shot view's expanded page.
  ['05-screens-visual-diff-ui-5', 'screens 5'],
  ['05-screens-census-1', 'census 1'],
  ['05-screens-census-2', 'census 2'],
  ['05-screens-census-3', 'census 3'],
  ['05-screens-census-4', 'census 4'],
  ['05-screens-census-5', 'census 5'],
  ['05-screens-census-6', 'census 6'],
  // Added since, in the config alone: census's category page.
  ['05-screens-census-7', 'census 7'],
  // Added since, in the config alone: census's Layout shift card.
  ['05-screens-census-8', 'census 8'],
  ['05-screens-census-9', 'census 9'],
  ['05-screens-census-10', 'census 10'],
  ['05-screens-census-11', 'census 11'],
  ['05-screens-census-12', 'census 12'],
  ['05-screens-census-13', 'census 13'],
  // Added since, in the config alone: blog's screens.
  ['05-screens-blog-1', 'blog 1'],
  ['05-screens-blog-2', 'blog 2'],
  // Added since, in the config alone: the manual's screens.
  ['05-screens-manual-1', 'manual 1'],
  ['05-screens-manual-2', 'manual 2'],
  ['05-screens-storybook-1', 'storybook 1'],
  ['05-pages', 'pages'],
  ['x-visual-diff-pages', 'console'],
  ['x-census-pages', 'census pages'],
  // Added since, in the config alone: the manual's tours as decided.
  ['x-manual-pages', 'manual pages'],
  ['06-flows-decisions', 'flows'],
];

const BEFORE_TIER_STEMS = {
  atoms: '01-atoms',
  molecules: '02-molecules',
  organisms: '03-organisms',
  templates: '04-templates',
  screens: '05-screens',
};

describe("the parent's visual-diff.config.json", () => {
  const config = readServedConfig(REPO_ROOT);

  it('lists the boards the console opened before, then those added since, in order', () => {
    // Arrange & Act: the config read above.

    // Assert
    expect(config.boards.map(({ stem, label }) => [stem, label])).toEqual(BEFORE_BOARDS);
  });

  it('maps each tier to the board it mapped to before', () => {
    // Arrange & Act: the config read above.

    // Assert
    expect(config.tierBoards).toEqual(BEFORE_TIER_STEMS);
  });

  it('names its own differ, Storybook and exports', () => {
    // Arrange & Act: the config read above.

    // Assert
    expect(config.differ).toBe('packages/visual-diff');
    expect(config.storybooks).toEqual([
      { filter: '@gate/storybook', static: 'apps/storybook/storybook-static' },
    ]);
    expect(config.designs).toBe('designs/exports');
  });

  it('is what the suite runs with, as the build inlines it', () => {
    // Arrange & Act & Assert
    expect(process.env.VISUAL_DIFF_CONFIG).toBe(servedConfigEnv(REPO_ROOT));
  });
});

describe('lib/served-config', () => {
  it('lists the boards in the picker’s order', () => {
    // Arrange & Act & Assert
    expect([...BOARDS]).toEqual(BEFORE_BOARDS.map(([stem]) => stem));
  });

  it('labels each board as the picker did', () => {
    // Arrange & Act & Assert
    for (const [stem, label] of BEFORE_BOARDS)
      expect(boardLabel(asBoard(stem))).toBe(label);
  });

  it('accepts a listed stem and nothing else', () => {
    // Arrange & Act & Assert
    expect(isBoard('05-pages')).toBe(true);
    expect(isBoard('x-console-components')).toBe(false);
    expect(isBoard('../05-pages')).toBe(false);
    expect(isBoard('')).toBe(false);
    expect(isBoard(null)).toBe(false);
  });

  it('refuses to make a board of a stem the config does not list', () => {
    // Arrange & Act & Assert
    expect(() => asBoard('tile-diff-example')).toThrow(/not a board/);
  });

  it('reads each tier’s stem, and none for a tier it does not map', () => {
    // Arrange & Act & Assert
    expect(tierStem('atoms')).toBe('01-atoms');
    expect(tierStem('screens')).toBe('05-screens');
    expect(tierStem('foundations')).toBeUndefined();
  });
});

/** A served child, with its own boards and its own differ. */
function child(
  config: Partial<ServedConfigFile> | string,
  differExports?: object,
): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-config-'));
  temporaryDirs.push(root);
  fs.writeFileSync(path.join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
  const differ = path.join(root, 'packages', 'visual-diff');
  fs.mkdirSync(differ, { recursive: true });
  const exportsMap =
    differExports ??
    Object.fromEntries(DIFFER_SUBPATHS.map((sub) => [sub, `./src/${sub.slice(2)}.mjs`]));
  fs.writeFileSync(
    path.join(differ, 'package.json'),
    JSON.stringify({ name: '@child/visual-diff', exports: exportsMap }),
  );
  const body =
    typeof config === 'string'
      ? config
      : JSON.stringify({
          schema: 1,
          differ: 'packages/visual-diff',
          storybooks: [],
          designs: 'designs/exports',
          tierBoards: { atoms: '01-atoms', screens: '05-screens' },
          boards: [
            { stem: '01-atoms', label: 'atoms' },
            { stem: '04-pages-home', label: 'home' },
            { stem: '05-screens-1', label: 'screens 1' },
          ],
          ...config,
        });
  fs.writeFileSync(path.join(root, CONFIG_FILE), body);

  return root;
}

describe('readServedConfig', () => {
  it('reads a child whose boards are not the parent’s', () => {
    // Arrange & Act
    const config = readServedConfig(child({}));

    // Assert
    expect(config.boards.map((board) => board.stem)).toEqual([
      '01-atoms',
      '04-pages-home',
      '05-screens-1',
    ]);
  });

  it('fails by name when the file is missing', () => {
    // Arrange
    const root = child({});
    fs.rmSync(path.join(root, CONFIG_FILE));

    // Act & Assert
    expect(() => readServedConfig(root)).toThrow(/visual-diff\.config\.json: missing/);
  });

  it('fails by name when the file is not JSON', () => {
    // Arrange & Act & Assert
    expect(() => readServedConfig(child('{ boards: '))).toThrow(/not JSON/);
  });

  // Each of these would widen the designs route's confinement, or point the
  // console at another tree; the build stops rather than serve it.
  it.each([
    ['another schema', { schema: 2 as unknown as 1 }, /schema/],
    [
      'a stem with a separator',
      { boards: [{ stem: '../01-atoms', label: 'x' }] },
      /not a path/,
    ],
    ['a stem that is a climb', { boards: [{ stem: '..', label: 'x' }] }, /not a path/],
    ['an absolute stem', { boards: [{ stem: '/etc/passwd', label: 'x' }] }, /not a path/],
    ['no board at all', { boards: [] }, /boards/],
    [
      'a stem listed twice',
      {
        boards: [
          { stem: '01-atoms', label: 'a' },
          { stem: '01-atoms', label: 'b' },
          { stem: '05-screens-1', label: 's' },
        ],
      },
      /01-atoms is listed twice/,
    ],
    [
      'a tier whose board is not listed',
      { tierBoards: { atoms: '09-nope' } },
      /tier atoms/,
    ],
    [
      'a differ outside the root',
      { differ: '../elsewhere' },
      /differ \.\.\/elsewhere is outside/,
    ],
    ['an absolute designs dir', { designs: '/tmp' }, /designs \/tmp is outside/],
    [
      'a Storybook built outside the root',
      { storybooks: [{ filter: '@child/storybook', static: '../../static' }] },
      /static .* is outside/,
    ],
    [
      'a Storybook script that is not one word',
      {
        storybooks: [
          { filter: '@child/storybook', static: 'static', script: 'build && rm -rf /' },
        ],
      },
      /single word/,
    ],
    [
      'an id match with no dev port',
      {
        storybooks: [
          { filter: '@child/storybook', static: 'static', idPrefixes: ['native-'] },
        ],
      },
      /names idPrefixes or a viewport but no devPort/,
    ],
    [
      'a dev port on one Storybook and not the other',
      {
        storybooks: [
          { filter: '@child/storybook', static: 'a' },
          { filter: '@child/storybook-native', static: 'b', devPort: 6007 },
        ],
      },
      /every entry has a devPort or none does/,
    ],
    [
      'a field it does not know',
      { extra: true } as Partial<ServedConfigFile>,
      /extra|Unrecognized/,
    ],
  ])('fails on %s', (_, config, message) => {
    // Arrange & Act & Assert
    expect(() => readServedConfig(child(config))).toThrow(message);
  });

  // Inventory C5: torn's policy declares no STORYBOOKS, so its config says where
  // each Storybook's dev server is, which stories it holds and how it builds.
  it('reads a second, native Storybook with its own port, ids, viewport and script', () => {
    // Arrange
    const storybooks = [
      {
        filter: '@child/storybook',
        static: 'apps/storybook/storybook-static',
        devPort: 6006,
      },
      {
        filter: '@child/storybook-native',
        static: 'apps/storybook-native/storybook-static',
        script: 'build-storybook',
        devPort: 6007,
        idPrefixes: ['native-', 'screens-mobile-'],
        viewport: 'mobile2',
      },
    ];

    // Act
    const config = readServedConfig(child({ storybooks }));

    // Assert
    expect(config.storybooks).toEqual(storybooks);
  });

  it('fails when the differ has no manifest', () => {
    // Arrange & Act & Assert
    expect(() => readServedConfig(child({ differ: 'packages/none' }))).toThrow(
      /differ packages\/none has no package\.json/,
    );
  });

  it('fails when the differ does not export a subpath the console imports', () => {
    // Arrange
    const root = child({}, { './policy': './src/policy.mjs' });

    // Act & Assert
    expect(() => readServedConfig(root)).toThrow(/does not export \.\/compare/);
  });
});

describe('a console built for a child', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /** The modules as a build for `root` inlines them. */
  async function builtFor(root: string) {
    vi.stubEnv('VISUAL_DIFF_CONFIG', servedConfigEnv(root));
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', root);
    vi.resetModules();

    return {
      config: await import('../lib/served-config'),
      comparison: await import('../lib/comparison'),
      route: await import('../app/api/designs/route'),
    };
  }

  it("lists the child's boards and maps its tiers, never the parent's", async () => {
    // Arrange & Act
    const { config, comparison } = await builtFor(child({}));

    // Assert
    expect([...config.BOARDS]).toEqual(['01-atoms', '04-pages-home', '05-screens-1']);
    expect(config.isBoard('05-pages')).toBe(false);
    expect(comparison.tierBoards('screens')).toEqual(['05-screens-1']);
    expect(comparison.tierBoards('molecules')).toEqual([]);
  });

  it("serves a board the child lists and refuses the parent's, unread", async () => {
    // Arrange
    const root = child({});
    fs.mkdirSync(path.join(root, 'designs', 'exports'), { recursive: true });
    fs.writeFileSync(path.join(root, 'designs', 'exports', '04-pages-home.png'), 'png');
    fs.writeFileSync(path.join(root, 'designs', 'exports', '05-pages.png'), 'png');
    const { route } = await builtFor(root);
    const ask = (board: string) =>
      route.GET(new Request(`http://localhost/api/designs?board=${board}`));
    const read = vi.spyOn(fs.promises, 'readFile');
    const readPaths = () => read.mock.calls.map(([file]) => String(file));
    try {
      // Act
      const listed = await ask('04-pages-home');
      const unlisted = await ask('05-pages');

      // Assert
      expect(listed.status).toBe(200);
      expect(unlisted.status).toBe(404);
      expect(readPaths().some((file) => file.endsWith('04-pages-home.png'))).toBe(true);
      expect(readPaths().some((file) => file.endsWith('05-pages.png'))).toBe(false);
    } finally {
      read.mockRestore();
    }
  });

  it('refuses to load when nothing inlined the config', async () => {
    // Arrange
    vi.stubEnv('VISUAL_DIFF_CONFIG', '');
    vi.resetModules();

    // Act & Assert
    await expect(import('../lib/served-config')).rejects.toThrow(/VISUAL_DIFF_CONFIG/);
  });
});

it('keeps the parent’s screens tier on every app’s screens board', () => {
  // Arrange & Act & Assert
  expect(tierBoards('screens')).toEqual(
    BEFORE_BOARDS.map(([stem]) => stem).filter((stem) => stem.startsWith('05-screens-')),
  );
});
