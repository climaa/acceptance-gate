import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as integrity from '../board-scale-integrity.mjs';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as policy from '../../packages/visual-diff/src/policy.mjs';

const {
  filesIn,
  fileProblems,
  gitNamesIn,
  joinProblems,
  plannedVariants,
  rawValueProblems,
  rawValueReport,
  readBoard,
  rulesLine,
  rulesOnlyReport,
  sizeScaleDeclared,
  syncProblems,
  variableProblems,
} = integrity;

/**
 * The join between the tier boards' tiles and the variants Storybook plans
 * (designs/STANDARD.md). Every failure is one sentence that names the story and
 * the board, because it is read by whoever added a story without its tile.
 */
const BADGE = 'atoms__desktop__light__atoms-badge--accent';
const BADGE_DARK = 'atoms__desktop__dark__atoms-badge--accent';
const CARD = 'molecules__desktop__light__molecules-card--default';

const check = (
  tiles: Record<string, string[]>,
  planned: string[],
  shared: string[] = [],
  drawnAhead: string[] = [],
  undrawn: string[] = [],
): string[] => joinProblems(tiles, planned, shared, drawnAhead, undrawn);

describe('joinProblems', () => {
  it('passes when every planned variant has exactly one tile on its tier board', () => {
    // Arrange & Act
    const problems = check({ '01-atoms': [BADGE, BADGE_DARK], '02-molecules': [CARD] }, [
      BADGE,
      BADGE_DARK,
      CARD,
    ]);

    // Assert
    expect(problems).toEqual([]);
  });

  it('names the story and the board a missing tile belongs on', () => {
    // Arrange & Act
    const problems = check({ '01-atoms': [BADGE] }, [BADGE, BADGE_DARK]);

    // Assert
    expect(problems).toEqual([
      'atoms-badge--accent (desktop, dark) has no tile on 01-atoms: a new story ships with its tile (designs/STANDARD.md)',
    ]);
  });

  it('names a tile whose variant Storybook does not plan', () => {
    // Arrange
    const renamed = 'atoms__desktop__light__atoms-badge--acent';

    // Act
    const problems = check({ '01-atoms': [renamed] }, []);

    // Assert
    expect(problems).toEqual([
      '01-atoms draws atoms-badge--acent (desktop, light), a variant Storybook does not plan: delete the tile with the story, or rename it with the story',
    ]);
  });

  it('names a tile that is not a variant key', () => {
    // Arrange & Act
    const problems = check({ '02-molecules': ['Tile Card'] }, []);

    // Assert
    expect(problems).toEqual([
      '02-molecules has a tile named "Tile Card", which is not a variant key: name it tier__viewport__theme__storyId, or move it off the tier board',
    ]);
  });

  it('names a tile drawn on another tier’s board', () => {
    // Arrange & Act
    const problems = check({ '02-molecules': [BADGE] }, [BADGE]);

    // Assert
    expect(problems).toEqual([
      '02-molecules draws atoms-badge--accent (desktop, light), whose tier board is 01-atoms',
    ]);
  });

  it('names a variant drawn on two boards', () => {
    // Arrange & Act
    const problems = check({ '01-atoms-1': [BADGE], '01-atoms-2': [BADGE] }, [BADGE]);

    // Assert
    expect(problems).toEqual([
      'atoms-badge--accent (desktop, light) is drawn twice, on 01-atoms-1 and 01-atoms-2',
    ]);
  });

  // A tier board that outgrows one export pages into -1, -2…, and is still that board.
  it('reads a paged tier board as its tier’s board', () => {
    // Arrange & Act
    const problems = check({ '01-atoms-2': [BADGE] }, [BADGE]);

    // Assert
    expect(problems).toEqual([]);
  });

  // A project whose screens span apps tiles each app's screens on
  // 05-screens-<app>, paged as 05-screens-<app>-1… (designs/STANDARD.md).
  const CONSOLE_SCREEN =
    'screens__desktop__light__screens-visual-diff-ui-dashboard--sample';

  it('reads an app’s paged screens board as that app’s screens board', () => {
    // Arrange & Act
    const problems = check({ '05-screens-visual-diff-ui-2': [CONSOLE_SCREEN] }, [
      CONSOLE_SCREEN,
    ]);

    // Assert
    expect(problems).toEqual([]);
  });

  it('names an app’s missing screen tile on that app’s screens board', () => {
    // Arrange
    const blog = 'screens__desktop__light__screens-blog-home--default';

    // Act
    const problems = check({ '05-screens-visual-diff-ui-1': [CONSOLE_SCREEN] }, [
      CONSOLE_SCREEN,
      blog,
    ]);

    // Assert
    expect(problems).toEqual([
      'screens-blog-home--default (desktop, light) has no tile on 05-screens: a new story ships with its tile (designs/STANDARD.md)',
    ]);
  });

  it('names a screen drawn on another app’s screens board', () => {
    // Arrange
    const blog = 'screens__desktop__light__screens-blog-home--default';

    // Act
    const problems = check(
      { '05-screens-visual-diff-ui-1': [CONSOLE_SCREEN, blog], '05-screens-blog-1': [] },
      [CONSOLE_SCREEN, blog],
    );

    // Assert
    expect(problems).toEqual([
      '05-screens-visual-diff-ui-1 draws screens-blog-home--default (desktop, light), whose tier board is 05-screens-blog',
    ]);
  });

  // An app the policy does not name yet keeps its screens board unjoined: its
  // tiles are drawn before the app is wired in.
  it('never joins the screens board of an app the policy does not name', () => {
    // Arrange & Act
    const problems = check(
      {
        '05-screens-someday-1': [
          'screens__desktop__light__screens-someday-home--default',
        ],
      },
      [],
    );

    // Assert
    expect(problems).toEqual([]);
  });

  // A planned key that is not a variant key names no story and no board, so no
  // tile can be asked of it.
  it('asks no tile of a planned key that is not a variant key', () => {
    // Arrange & Act
    const problems = check({ '01-atoms': [BADGE] }, [BADGE, 'not-a-variant-key']);

    // Assert
    expect(problems).toEqual([]);
  });

  // One tile can fail several ways at once; each is named, in this order.
  it('names every way one tile fails, in order', () => {
    // Arrange & Act
    const problems = check({ '01-atoms': [BADGE], '02-molecules': [BADGE] }, []);

    // Assert
    expect(problems).toEqual([
      '01-atoms draws atoms-badge--accent (desktop, light), a variant Storybook does not plan: delete the tile with the story, or rename it with the story',
      '02-molecules draws atoms-badge--accent (desktop, light), whose tier board is 01-atoms',
      '02-molecules draws atoms-badge--accent (desktop, light), a variant Storybook does not plan: delete the tile with the story, or rename it with the story',
      'atoms-badge--accent (desktop, light) is drawn twice, on 01-atoms and 02-molecules',
    ]);
  });

  // 00-, 05-, 06- and x- boards are reference: their frames are never joined.
  it('never joins a reference board', () => {
    // Arrange & Act
    const problems = check(
      { '00-foundations': ['Palette'], 'x-console-components': [BADGE] },
      [],
    );

    // Assert
    expect(problems).toEqual([]);
  });

  // A child's boards are product-only: a story it shares with the parent is
  // drawn on the parent's boards, so the child needs no tile for it.
  it('asks no tile of a story drawn in the parent', () => {
    // Arrange & Act
    const problems = check(
      { '01-atoms': [] },
      [BADGE, BADGE_DARK],
      ['atoms-badge--accent'],
    );

    // Assert
    expect(problems).toEqual([]);
  });

  // A project drew its boards before writing its stories: the tiles stand
  // until each story lands, and the list of such stories only shrinks.
  it('passes a tile drawn ahead of its story', () => {
    // Arrange & Act
    const problems = check(
      { '01-atoms': [BADGE, BADGE_DARK] },
      [],
      [],
      ['atoms-badge--accent'],
    );

    // Assert
    expect(problems).toEqual([]);
  });

  it('names a drawn-ahead story that is written now', () => {
    // Arrange & Act
    const problems = check(
      { '01-atoms': [BADGE, BADGE_DARK] },
      [BADGE, BADGE_DARK],
      [],
      ['atoms-badge--accent'],
    );

    // Assert
    expect(problems).toEqual([
      'atoms-badge--accent is written now: strike it off designs/drawn-ahead-stories.json',
    ]);
  });

  it('names a drawn-ahead story that no board draws', () => {
    // Arrange & Act
    const problems = check({ '01-atoms': [] }, [], [], ['atoms-badge--accent']);

    // Assert
    expect(problems).toEqual([
      'designs/drawn-ahead-stories.json lists atoms-badge--accent, which no tier board draws: strike it off',
    ]);
  });

  it('still names an unplanned tile whose story is not on the list', () => {
    // Arrange & Act
    const problems = check({ '01-atoms': [BADGE] }, [], [], ['molecules-card--default']);

    // Assert
    expect(problems).toEqual([
      '01-atoms draws atoms-badge--accent (desktop, light), a variant Storybook does not plan: delete the tile with the story, or rename it with the story',
      'designs/drawn-ahead-stories.json lists molecules-card--default, which no tier board draws: strike it off',
    ]);
  });

  // A story written before its tiles are drawn, the reverse: no tile is asked
  // of it while it is listed, and the list only shrinks.
  it('asks no tile of a story written ahead of its drawing', () => {
    // Arrange & Act
    const problems = check(
      { '01-atoms': [] },
      [BADGE, BADGE_DARK],
      [],
      [],
      ['atoms-badge--accent'],
    );

    // Assert
    expect(problems).toEqual([]);
  });

  it('names an undrawn story that a board draws now', () => {
    // Arrange & Act
    const problems = check(
      { '01-atoms': [BADGE, BADGE_DARK] },
      [BADGE, BADGE_DARK],
      [],
      [],
      ['atoms-badge--accent'],
    );

    // Assert
    expect(problems).toEqual([
      'atoms-badge--accent is drawn now: strike it off designs/undrawn-stories.json',
    ]);
  });

  it('names an undrawn story that Storybook does not plan', () => {
    // Arrange & Act
    const problems = check({ '01-atoms': [] }, [], [], [], ['atoms-badge--accent']);

    // Assert
    expect(problems).toEqual([
      'designs/undrawn-stories.json lists atoms-badge--accent, which Storybook does not plan: strike it off',
    ]);
  });

  it('still asks a tile of a planned story that is not on the list', () => {
    // Arrange & Act
    const problems = check(
      { '01-atoms': [] },
      [BADGE],
      [],
      [],
      ['molecules-card--default'],
    );

    // Assert
    expect(problems).toEqual([
      'atoms-badge--accent (desktop, light) has no tile on 01-atoms: a new story ships with its tile (designs/STANDARD.md)',
      'designs/undrawn-stories.json lists molecules-card--default, which Storybook does not plan: strike it off',
    ]);
  });
});

describe('fileProblems', () => {
  it('passes when every board file has its export and every export its file', () => {
    // Arrange & Act & Assert
    expect(fileProblems(['01-atoms', '05-pages'], ['05-pages', '01-atoms'])).toEqual([]);
  });

  it('names a board file with no export, and an export with no board file', () => {
    // Arrange & Act
    const problems = fileProblems(['01-atoms', '02-molecules'], ['01-atoms', 'pages']);

    // Assert
    expect(problems).toEqual([
      'designs/02-molecules.pen has no export: export the board',
      'exports/pages.png has no designs/pages.pen it was exported from',
    ]);
  });
});

describe('variableProblems', () => {
  it('passes when every board file carries 00-foundations’ variables', () => {
    // Arrange & Act & Assert
    expect(variableProblems({ '00-foundations': 'a1', '01-atoms': 'a1' })).toEqual([]);
  });

  it('names a board file whose copy of the variables drifted', () => {
    // Arrange & Act
    const problems = variableProblems({ '00-foundations': 'a1', '01-atoms': 'b2' });

    // Assert
    expect(problems).toEqual([
      "01-atoms.pen's variables differ from 00-foundations.pen's: run `pnpm boards:sync`",
    ]);
  });

  it('names the source board file when it is missing', () => {
    // Arrange & Act & Assert
    expect(variableProblems({ '01-atoms': 'a1' })).toEqual([
      "designs/00-foundations.pen is missing: it is the variables' source",
    ]);
  });
});

describe('readBoard', () => {
  it('asks no board of a component library, and still fingerprints its variables', () => {
    // Arrange
    const library = { children: [{ name: 'Components' }], variables: { bg: {} } };

    // Act
    const read = readBoard(library, 'pages.lib');

    // Assert
    expect(read.problems).toEqual([]);
    expect(read.fingerprint).toEqual(expect.any(String));
  });

  const VARIABLES = { bg: { type: 'color', value: '#fff' } };
  const document = (children: unknown[], variables: unknown = VARIABLES) => ({
    version: '1',
    themes: { mode: ['light', 'dark'] },
    variables,
    children,
  });
  const tile = (name: string, children: unknown[] = []) => ({
    type: 'frame',
    name,
    children,
  });

  it('reads the tiles under the board, without descending into a tile', () => {
    // Arrange
    const board = tile('01-atoms — Atoms', [
      tile('atoms-badge--accent', [
        tile('Tiles', [
          tile(BADGE, [tile('atoms__inner__light__x--y')]),
          tile(BADGE_DARK),
        ]),
      ]),
    ]);

    // Act
    const read = readBoard(document([tile('Components'), board]), '01-atoms');

    // Assert
    expect({ problems: read.problems, tiles: read.tileNames }).toEqual({
      problems: [],
      tiles: [BADGE, BADGE_DARK],
    });
  });

  it('reads a board saved on a page, as Pen writes a document since version 2.26', () => {
    // Arrange
    const board = tile('01-atoms — Atoms', [
      tile('Tiles', [tile(BADGE), tile(BADGE_DARK)]),
    ]);
    const page = { type: 'page', name: 'Page 1', children: [board] };

    // Act
    const read = readBoard(document([page]), '01-atoms');

    // Assert
    expect({ problems: read.problems, tiles: read.tileNames }).toEqual({
      problems: [],
      tiles: [BADGE, BADGE_DARK],
    });
  });

  it('names a file whose board is named for another stem', () => {
    // Arrange & Act
    const read = readBoard(document([tile('01-atom — Atoms')]), '01-atoms');

    // Assert
    expect(read.problems).toEqual([
      'designs/01-atoms.pen must hold one board, named "01-atoms — <title>"; it holds 01-atom',
    ]);
  });

  it('names a file that holds two boards', () => {
    // Arrange & Act
    const read = readBoard(
      document([tile('01-atoms — Atoms'), tile('02-molecules — Molecules')]),
      '01-atoms',
    );

    // Assert
    expect(read.problems).toEqual([
      'designs/01-atoms.pen must hold one board, named "01-atoms — <title>"; it holds 01-atoms, 02-molecules',
    ]);
  });

  // Key order is how Pencil happens to write a file, not what its variables are.
  it('fingerprints the variables, not the order their keys were written in', () => {
    // Arrange & Act
    const a = readBoard(document([], { x: { value: 1, type: 'n' } }), '00-foundations');
    const b = readBoard(document([], { x: { type: 'n', value: 1 } }), '00-foundations');
    const c = readBoard(document([], { x: { type: 'n', value: 2 } }), '00-foundations');

    // Assert
    expect({
      same: a.fingerprint === b.fingerprint,
      other: a.fingerprint === c.fingerprint,
    }).toEqual({
      same: true,
      other: false,
    });
  });
});

describe('syncProblems', () => {
  it('passes when the tile map lists exactly the tiles the board draws', () => {
    // Arrange & Act & Assert
    expect(syncProblems('01-atoms', [BADGE, BADGE_DARK], [BADGE_DARK, BADGE])).toEqual(
      [],
    );
  });

  it('names a tile drawn since the export, and one deleted since', () => {
    // Arrange & Act
    const problems = syncProblems('01-atoms', [BADGE], [BADGE_DARK]);

    // Assert
    expect(problems).toEqual([
      `01-atoms.pen draws ${BADGE}, which 01-atoms.tiles.json lacks: export 01-atoms.pen again`,
      `01-atoms.tiles.json has ${BADGE_DARK}, which 01-atoms.pen no longer draws: export 01-atoms.pen again`,
    ]);
  });
});

describe('rawValueProblems', () => {
  /** A board with one light tile holding `nodes`. */
  const boardWith = (...nodes: object[]) => ({
    children: [
      {
        name: '01-atoms — Atoms',
        children: [{ name: BADGE, reusable: true, fill: '#ffffff', children: nodes }],
      },
    ],
  });
  const colours = { sizes: false };
  const sizes = { sizes: true };

  it('passes a tile drawn only in variables', () => {
    // Arrange & Act
    const board = boardWith({ name: 'Label', fill: '$text', fontSize: '$text-sm' });

    // Assert
    expect(rawValueProblems(board, '01-atoms', sizes)).toEqual([]);
  });

  it('names a raw colour inside a tile', () => {
    // Arrange & Act
    const board = boardWith({ name: 'Label', fill: '#111111' });

    // Assert
    expect(rawValueProblems(board, '01-atoms', colours)).toEqual([
      `01-atoms › ${BADGE} › Label has a raw fill #111111: use a variable, or tag the node colour-exempt: <reason>`,
    ]);
  });

  it('passes a tagged swatch, a transparent fill and the tile’s own card', () => {
    // Arrange & Act
    const board = boardWith(
      { name: 'Swatch', fill: '#ff0000', context: 'colour-exempt: primitive swatch' },
      { name: 'Clear', fill: '#00000000' },
    );

    // Assert
    expect(rawValueProblems(board, '01-atoms', colours)).toEqual([]);
  });

  it('asks nothing of sizes until the size scale is declared', () => {
    // Arrange & Act
    const board = boardWith({ name: 'Label', fontSize: 14, gap: 4 });

    // Assert
    expect(rawValueProblems(board, '01-atoms', colours)).toEqual([]);
  });

  it('names a raw size once the size scale is declared', () => {
    // Arrange & Act
    const board = boardWith({ name: 'Row', padding: [2, '$space-1'] });

    // Assert
    expect(rawValueProblems(board, '01-atoms', sizes)).toEqual([
      `01-atoms › ${BADGE} › Row has a raw padding [2,"$space-1"]: use a size variable, or tag the node size-exempt: <reason>`,
    ]);
  });

  it('passes a zero size and a tagged stand-in for a computed one', () => {
    // Arrange & Act
    const board = boardWith(
      { name: 'Flush', padding: 0, gap: 0 },
      {
        name: 'Link · underlined (drawn)',
        gap: 1,
        context: 'size-exempt: underline offset',
      },
    );

    // Assert
    expect(rawValueProblems(board, '01-atoms', sizes)).toEqual([]);
  });

  it('holds a Drawing frame on a project board to the same rule', () => {
    // Arrange & Act
    const board = {
      children: [
        {
          name: 'x-example — Example',
          children: [
            {
              name: 'Drawing Panel',
              fill: '#ffffff',
              children: [{ name: 'Edge', stroke: '#e2e2e2' }],
            },
          ],
        },
      ],
    };

    // Assert
    expect(rawValueProblems(board, 'x-example', colours)).toEqual([
      'x-example › Drawing Panel › Edge has a raw stroke #e2e2e2: use a variable, or tag the node colour-exempt: <reason>',
    ]);
  });
});

describe('rawValueReport', () => {
  it('tallies what became of every raw value: named, exempt, or the board’s paper', () => {
    // Arrange
    const board = {
      children: [
        {
          name: '01-atoms — Atoms',
          children: [
            {
              name: BADGE,
              reusable: true,
              fill: '#ffffff',
              children: [
                { name: 'Label', fill: '#111111', fontSize: 14 },
                { name: 'Swatch', fill: '#ff0000', context: 'colour-exempt: swatch' },
                { name: 'Offset', gap: 1, context: 'size-exempt: underline offset' },
                { name: 'home', fill: '#eeeeee' },
              ],
            },
          ],
        },
      ],
    };

    // Act
    const { problems, tally } = rawValueReport(board, '01-atoms', { sizes: true });

    // Assert
    expect(tally).toEqual({ colour: 1, size: 1, exempt: 2, chrome: 2 });
    expect(problems).toEqual([
      `01-atoms › ${BADGE} › Label has a raw fill #111111: use a variable, or tag the node colour-exempt: <reason>`,
      `01-atoms › ${BADGE} › Label has a raw fontSize 14: use a size variable, or tag the node size-exempt: <reason>`,
    ]);
  });
});

describe('rulesLine', () => {
  const clean = { problems: [], tally: { colour: 0, size: 0, exempt: 6, chrome: 0 } };

  it('prints one ok line per clean board, in the per-board format', () => {
    // Arrange & Act & Assert
    expect(rulesLine('05-pages', clean, { count: 119, differ: false })).toEqual({
      ok: true,
      lines: [
        'ok   05-pages.pen               colour 0 · size 0 · exempt 6 · chrome 0 · variables 119',
      ],
    });
  });

  it('fails a board whose variables differ from 00-foundations, and says so', () => {
    // Arrange & Act
    const { ok, lines } = rulesLine('01-atoms', clean, { count: 3, differ: true });

    // Assert
    expect(ok).toBe(false);
    expect(lines[0]).toMatch(
      /^FAIL 01-atoms\.pen .* \(differ from 00-foundations\.pen\)$/,
    );
  });

  it('lists the first 20 problems beneath a failing board, then how many more', () => {
    // Arrange
    const problems = Array.from({ length: 22 }, (_, i) => `problem ${i}`);
    const report = { problems, tally: { colour: 22, size: 0, exempt: 0, chrome: 0 } };

    // Act
    const { ok, lines } = rulesLine('02-molecules', report, { count: 37, differ: false });

    // Assert
    expect(ok).toBe(false);
    expect(lines).toHaveLength(22);
    expect(lines[1]).toBe('      problem 0');
    expect(lines[21]).toBe('      … 2 more');
  });
});

describe('sizeScaleDeclared', () => {
  it('is on once 00-foundations declares a number variable, and off before', () => {
    // Arrange & Act & Assert
    expect({
      colourOnly: sizeScaleDeclared({ text: { type: 'color', value: '#111111' } }),
      withScale: sizeScaleDeclared({ 'space-1': { type: 'number', value: 4 } }),
      none: sizeScaleDeclared(undefined),
    }).toEqual({ colourOnly: false, withScale: true, none: false });
  });
});

/**
 * The check reads what git tracks, so a clean checkout and a working tree agree.
 * What it does not read it names: a board deleted without `git rm`, a board that
 * is not JSON, and (in `--rules-only`) an untracked board, which is skipped.
 */
describe('tracked board files', () => {
  let root: string | undefined;

  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
    root = undefined;
  });

  /** A board file holding one frame named for its stem, with one variable. */
  const board = (stem: string) =>
    JSON.stringify({
      children: [{ name: `${stem} — Board`, children: [] }],
      variables: { a: 1 },
    });

  /** A repository whose `designs/` holds `committed` boards, then `loose` ones on disk. */
  function repo(committed: Record<string, string>, loose: Record<string, string> = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'board-tracked-'));
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir });
    git('init', '-q');
    mkdirSync(join(dir, 'designs'));
    for (const [name, text] of Object.entries(committed)) {
      writeFileSync(join(dir, 'designs', name), text);
    }
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'boards');
    for (const [name, text] of Object.entries(loose)) {
      writeFileSync(join(dir, name), text);
    }
    return dir;
  }

  it('names a file outside ASCII as itself, not as git quotes it', () => {
    // Arrange
    root = repo({ 'x-café.pen': board('x-café') });

    // Act
    const names = gitNamesIn(root, join(root, 'designs'));

    // Assert
    expect(names).toEqual(['x-café.pen']);
  });

  it('sorts files into tracked, deleted and untracked, and leaves gitignored ones out', () => {
    // Arrange
    root = repo(
      {
        '00-foundations.pen': board('00-foundations'),
        '01-atoms.pen': board('01-atoms'),
      },
      {
        '.gitignore': 'designs/x-scratch.pen\n',
        'designs/x-scratch.pen': '{}',
        'designs/07-new.pen': board('07-new'),
      },
    );
    unlinkSync(join(root, 'designs', '01-atoms.pen'));

    // Act
    const files = filesIn(root, join(root, 'designs'));

    // Assert
    expect(files).toEqual({
      tracked: ['00-foundations.pen'],
      deleted: ['01-atoms.pen'],
      untracked: ['07-new.pen'],
    });
  });

  it('passes clean boards one line each and skips an untracked one without failing', () => {
    // Arrange
    root = repo(
      {
        '00-foundations.pen': board('00-foundations'),
        '01-atoms.pen': board('01-atoms'),
      },
      { 'designs/07-new.pen': board('07-new') },
    );

    // Act
    const { ok, lines } = rulesOnlyReport(root);

    // Assert
    expect(ok).toBe(true);
    expect(lines).toEqual([
      'ok   00-foundations.pen         colour 0 · size 0 · exempt 0 · chrome 0 · variables 1',
      'ok   01-atoms.pen               colour 0 · size 0 · exempt 0 · chrome 0 · variables 1',
      'skip 07-new.pen                 untracked: `git add` it to check it',
    ]);
  });

  it('fails a tracked board deleted from disk instead of dropping it from the list', () => {
    // Arrange
    root = repo({
      '00-foundations.pen': board('00-foundations'),
      '01-atoms.pen': board('01-atoms'),
    });
    unlinkSync(join(root, 'designs', '01-atoms.pen'));

    // Act
    const { ok, lines } = rulesOnlyReport(root);

    // Assert
    expect(ok).toBe(false);
    expect(lines[0]).toBe(
      'FAIL 01-atoms.pen               is deleted but still tracked: `git rm` it or restore it',
    );
  });

  it('fails a board that is not JSON with a line of its own, not a stack trace', () => {
    // Arrange
    root = repo({
      '00-foundations.pen': board('00-foundations'),
      '01-atoms.pen': '{ nope',
    });

    // Act
    const { ok, lines } = rulesOnlyReport(root);

    // Assert
    expect(ok).toBe(false);
    expect(lines[0]).toMatch(/^FAIL 01-atoms\.pen +is not readable JSON \(/);
    expect(lines).toContain(
      'ok   00-foundations.pen         colour 0 · size 0 · exempt 0 · chrome 0 · variables 1',
    );
  });

  it('fails a board whose frame is not named for its file', () => {
    // Arrange
    root = repo({
      '00-foundations.pen': board('00-foundations'),
      '01-atoms.pen': board('02-molecules'),
    });

    // Act
    const { ok, lines } = rulesOnlyReport(root);

    // Assert
    expect(ok).toBe(false);
    expect(lines).toContain(
      '      designs/01-atoms.pen must hold one board, named "01-atoms — <title>"; it holds 02-molecules',
    );
  });
});

describe('joinProblems for a story listed for the locale axis', () => {
  it('joins the first locale to its four-part tile and asks none for the others', () => {
    // Arrange
    const id = 'atoms-badge--accent';
    const planned = (policy.LOCALES as string[]).map(
      (locale) => `atoms__desktop__light__${locale}__${id}`,
    );

    // Act
    const problems = check({ '01-atoms': [BADGE] }, planned);

    // Assert
    expect(problems).toEqual([]);
  });
});

describe('plannedVariants', () => {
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
  const planOf = (...indexes: string[]): string[] => [
    ...new Set<string>(plannedVariants(indexes).map(({ id }: { id: string }) => id)),
  ];

  it("plans a second build's stories beside the first's", () => {
    // Arrange
    const [web, native] = [indexOf('atoms-badge--accent'), indexOf('atoms-pill--new')];

    // Act
    const ids = planOf(web, native);

    // Assert
    expect(ids).toEqual(['atoms-badge--accent', 'atoms-pill--new']);
  });

  it('reads a later build that lists no story yet as none', () => {
    // Act
    const ids = planOf(indexOf('atoms-badge--accent'), indexOf());

    // Assert
    expect(ids).toEqual(['atoms-badge--accent']);
  });

  it('refuses a first build that lists no story', () => {
    // Act
    const plan = () => planOf(indexOf(), indexOf('atoms-badge--accent'));

    // Assert
    expect(plan).toThrow(/no entries/);
  });
});
