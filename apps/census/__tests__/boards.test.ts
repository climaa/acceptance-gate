import { describe, expect, it } from 'vitest';

import {
  type BoardInputs,
  boardComplete,
  boardMissing,
  boardOwner,
  configStems,
  listedStems,
  workspaceBoards,
} from '@/lib/collect/boards.ts';

const SCREEN = 'screens__desktop__light__screens-census-home--sample';
const ATOM = 'atoms__desktop__light__atoms-badge--accent';

/** A checkout whose census boards are fully wired; each test breaks the part it needs. */
function inputs(overrides: Partial<BoardInputs> = {}): BoardInputs {
  return {
    stems: ['01-atoms', '05-screens-census-1', 'x-census-pages', '00-foundations'],
    exported: new Set([
      '01-atoms.png',
      '01-atoms.json',
      '01-atoms.tiles.json',
      '05-screens-census-1.png',
      '05-screens-census-1.json',
      '05-screens-census-1.tiles.json',
      'x-census-pages.png',
      'x-census-pages.json',
    ]),
    console: {
      boards: new Set(['01-atoms', '05-screens-census-1', 'x-census-pages']),
      tileMaps: new Set(['01-atoms', '05-screens-census-1']),
    },
    tileKeys: new Map([
      ['01-atoms', [ATOM]],
      ['05-screens-census-1', [SCREEN]],
    ]),
    storyIds: new Set(['atoms-badge--accent', 'screens-census-home--sample']),
    ...overrides,
  };
}

describe('boardOwner', () => {
  it.each([
    ['01-atoms', 'packages/ui'],
    ['04-templates', 'packages/ui'],
    ['05-screens-census-5', 'apps/census'],
    ['05-screens-visual-diff-ui-2', 'apps/visual-diff-ui'],
    ['05-screens-blog', 'apps/blog'],
    ['x-census-pages', 'apps/census'],
    ['00-foundations', null],
    ['06-flows-decisions', null],
    ['05-pages', null],
  ])('gives %s to %s', (stem, owner) => {
    expect(boardOwner(stem)).toBe(owner);
  });
});

describe('workspaceBoards', () => {
  it("lists an app's screens and pages boards, each check that applies passed", () => {
    const rows = workspaceBoards('apps/census', inputs());

    expect(rows).toEqual([
      {
        stem: '05-screens-census-1',
        png: true,
        json: true,
        tiles: true,
        console: true,
        screens: true,
      },
      {
        stem: 'x-census-pages',
        png: true,
        json: true,
        tiles: null,
        console: true,
        screens: null,
      },
    ]);
    expect(rows.every(boardComplete)).toBe(true);
  });

  it('gives the tier boards to packages/ui, with no screens check', () => {
    const rows = workspaceBoards('packages/ui', inputs());

    expect(rows).toEqual([
      {
        stem: '01-atoms',
        png: true,
        json: true,
        tiles: true,
        console: true,
        screens: null,
      },
    ]);
  });

  it('marks a board exported but left out of the console', () => {
    const wired = inputs();
    const half = inputs({
      console: { boards: wired.console!.boards, tileMaps: new Set(['01-atoms']) },
    });

    const [row] = workspaceBoards('apps/census', half);

    expect(row?.console).toBe(false);
    expect(boardMissing(row!)).toEqual(['console']);
  });

  it('marks a missing sidecar and tile map', () => {
    const exported = new Set(['05-screens-census-1.png']);

    const [row] = workspaceBoards('apps/census', inputs({ exported }));

    expect(boardMissing(row!)).toEqual(['json', 'tiles']);
  });

  it('marks a screens board with a tile no story stands behind', () => {
    const storyIds = new Set(['atoms-badge--accent']);

    const [row] = workspaceBoards('apps/census', inputs({ storyIds }));

    expect(row?.screens).toBe(false);
  });

  it('leaves the console check out in a checkout with no console', () => {
    const rows = workspaceBoards('apps/census', inputs({ console: null }));

    expect(rows.map((row) => row.console)).toEqual([null, null]);
    expect(rows.every(boardComplete)).toBe(true);
  });

  it('lists nothing for a workspace that owns no board', () => {
    expect(workspaceBoards('packages/logger', inputs())).toEqual([]);
  });
});

describe('configStems', () => {
  const stems = ['01-atoms', '05-screens-census-1'];

  it('reads the stems the config lists that have a board', () => {
    const source = JSON.stringify({
      boards: [
        { stem: '05-screens-census-1', label: 'census 1' },
        { stem: 'not-a-board', label: 'nope' },
      ],
    });

    expect(configStems(source, stems)).toEqual(new Set(['05-screens-census-1']));
  });

  it('lists nothing for a file that is not JSON or has no board list', () => {
    expect(configStems('{ boards', stems)).toEqual(new Set());
    expect(configStems('{"schema":1}', stems)).toEqual(new Set());
  });
});

describe('listedStems', () => {
  const stems = ['01-atoms', '05-screens-census-1', '05-screens-census-2'];

  it('reads the stems of the named array only', () => {
    const source = [
      "const TIER_STEMS = { atoms: '01-atoms' };",
      'export const DESIGN_BOARDS = [',
      "  '05-screens-census-1',",
      "  'not-a-board',",
      '] as const;',
    ].join('\n');

    expect(listedStems(source, 'DESIGN_BOARDS', stems)).toEqual(
      new Set(['05-screens-census-1']),
    );
  });

  it('reads a tuple list and skips an import path', () => {
    const source = [
      "import census2 from '../designs/exports/05-screens-census-2.tiles.json';",
      'const TILE_MAPS = [',
      "  ['01-atoms', atoms],",
      "  ['05-screens-census-1', census1],",
      '] as const;',
    ].join('\n');

    expect(listedStems(source, 'TILE_MAPS', stems)).toEqual(
      new Set(['01-atoms', '05-screens-census-1']),
    );
  });

  it('lists nothing when the array is not there', () => {
    expect(listedStems('export const OTHER = [];', 'DESIGN_BOARDS', stems)).toEqual(
      new Set(),
    );
  });
});
