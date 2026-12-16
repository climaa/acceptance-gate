// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { describe, expect, it } from 'vitest';
import {
  comparisonHref,
  comparisonPath,
  defaultBoard,
  designHref,
  tierBoards,
  variantBoards,
  isComparisonPath,
  parseComparisonPath,
  reportPath,
} from '../lib/comparison';
import { asBoard, isBoard } from '../lib/served-config';

/**
 * A comparison's address. Every reader of it — the report's compare buttons,
 * the modal's arrows, the copy-link button, the proxy's redirect and the page's
 * own `<head>` — builds it here, so the link a reviewer copies is the link the
 * proxy accepts.
 */

const REPORT = 'main-2026-08-17__main-2026-08-13';
const KEY = 'atoms__desktop__light__atoms-prose--default';

describe('comparisonPath', () => {
  it('nests the variant key under its report', () => {
    // Act
    const at = comparisonPath(REPORT, KEY);

    // Assert
    expect(at).toBe(`/report/${REPORT}/compare/${KEY}`);
  });

  // A key is `[a-z0-9-]` and `__` today, but the path is built from whatever it
  // is handed: a character the URL grammar reserves must not split the segment.
  it('encodes each segment, so neither can spill into the next', () => {
    // Act
    const at = comparisonPath('a/b', 'c?d');

    // Assert
    expect(at).toBe('/report/a%2Fb/compare/c%3Fd');
  });
});

describe('comparisonHref', () => {
  it('leaves the default mode out, so a comparison has one bare link', () => {
    // Act
    const href = comparisonHref(REPORT, KEY, 'diff');

    // Assert
    expect(href).toBe(comparisonPath(REPORT, KEY));
  });

  it('carries any other mode in the query string', () => {
    // Act
    const href = comparisonHref(REPORT, KEY, 'slider');

    // Assert
    expect(href).toBe(`${comparisonPath(REPORT, KEY)}?mode=slider`);
  });

  // `actual size` is the one mode with a space in it.
  it('encodes a mode with a space in it', () => {
    // Act
    const href = comparisonHref(REPORT, KEY, 'actual size');

    // Assert
    expect(href).toBe(`${comparisonPath(REPORT, KEY)}?mode=actual+size`);
  });

  it('is the bare path when no mode is given', () => {
    // Act
    const href = comparisonHref(REPORT, KEY);

    // Assert
    expect(href).toBe(comparisonPath(REPORT, KEY));
  });
});

describe('reportPath', () => {
  it('is where a comparison closes to', () => {
    // Act
    const at = reportPath(REPORT);

    // Assert
    expect(at).toBe(`/report/${REPORT}`);
  });
});

describe('isComparisonPath', () => {
  it('recognises a comparison', () => {
    // Act
    const answer = isComparisonPath(comparisonPath(REPORT, KEY));

    // Assert
    expect(answer).toBe(true);
  });

  it('does not mistake the report itself for one', () => {
    // Act
    const answer = isComparisonPath(reportPath(REPORT));

    // Assert
    expect(answer).toBe(false);
  });

  it('refuses a path with anything after the key', () => {
    // Act
    const answer = isComparisonPath(`${comparisonPath(REPORT, KEY)}/opengraph-image`);

    // Assert
    expect(answer).toBe(false);
  });
});

describe('parseComparisonPath', () => {
  it('reads back exactly what comparisonPath wrote', () => {
    // Act
    const parsed = parseComparisonPath(comparisonPath(REPORT, KEY));

    // Assert
    expect(parsed).toEqual({ reportId: REPORT, key: KEY });
  });

  // The proxy, the modal and the report must agree on this round trip for
  // any input, including the characters the URL grammar reserves.
  it('round-trips segments carrying reserved characters', () => {
    // Act
    const parsed = parseComparisonPath(comparisonPath('a/b', 'c?d'));

    // Assert
    expect(parsed).toEqual({ reportId: 'a/b', key: 'c?d' });
  });

  it('is null for a segment that will not decode, rather than throwing', () => {
    // Act
    const parsed = parseComparisonPath(`/report/${REPORT}/compare/%`);

    // Assert
    expect(parsed).toBeNull();
  });

  it('is null for the report itself', () => {
    // Act
    const parsed = parseComparisonPath(reportPath(REPORT));

    // Assert
    expect(parsed).toBeNull();
  });

  it('is null for an empty key', () => {
    // Act
    const parsed = parseComparisonPath(`/report/${REPORT}/compare/`);

    // Assert
    expect(parsed).toBeNull();
  });
});

describe('defaultBoard', () => {
  // Every tier has its own board, and a variant with no tile map read opens on
  // its tier's, on the first page of a paged one (designs/STANDARD.md, Paging).
  it.each([
    ['templates', '04-templates'],
    ['organisms', '03-organisms-1'],
    ['molecules', '02-molecules-1'],
    ['atoms', '01-atoms-1'],
  ] as const)('opens a %s variant on the %s board', (tier, board) => {
    // Act
    const chosen = defaultBoard({ tier, key: `${tier}__desktop__light__x--y` }, {});

    // Assert
    expect(chosen).toBe(board);
  });

  // One app's screens (designs/STANDARD.md): the console's screens open on the
  // first page of its own screens board, and a screen whose app the policy does
  // not name on the first of the tier's boards.
  it.each([
    ['screens-visual-diff-ui-dashboard--sample', '05-screens-visual-diff-ui-1'],
    ['screens-garden-reader-plantscreen--default', '05-screens-visual-diff-ui-1'],
  ] as const)('opens the screen %s on %s', (id, board) => {
    // Act
    const chosen = defaultBoard(
      { tier: 'screens', key: `screens__mobile__dark__${id}` },
      {},
    );

    // Assert
    expect(chosen).toBe(board);
  });

  it('opens a variant on the board its tile map says draws it', () => {
    // Arrange
    const key = 'templates__desktop__light__templates-home--default';

    // Act
    const chosen = defaultBoard(
      { tier: 'templates', key },
      { [key]: asBoard('05-pages') },
    );

    // Assert
    expect(chosen).toBe('05-pages');
  });
});

describe('tierBoards', () => {
  it('is the tier board alone on a tier that is not paged', () => {
    // Act
    const boards = tierBoards('templates');

    // Assert
    expect(boards).toEqual(['04-templates']);
  });

  it('is every page of a paged tier board, in order', () => {
    // Act
    const boards = tierBoards('molecules');

    // Assert
    expect(boards).toEqual(['02-molecules-1', '02-molecules-2', '02-molecules-3']);
  });
});

describe('variantBoards', () => {
  // The console's screens are tiled on its own app's board (designs/STANDARD.md,
  // "One app's screens"), so they open on every page of it, in order.
  it("is every page of the console's own screens board for its screens", () => {
    // Arrange
    const key = 'screens__desktop__light__screens-visual-diff-ui-dashboard--sample';

    // Act
    const boards = variantBoards({ tier: 'screens', key });

    // Assert
    expect(boards).toEqual([
      '05-screens-visual-diff-ui-1',
      '05-screens-visual-diff-ui-2',
      '05-screens-visual-diff-ui-3',
      '05-screens-visual-diff-ui-4',
      '05-screens-visual-diff-ui-5',
    ]);
  });

  it("falls back to the tier's pages for a screen whose app the policy does not name", () => {
    // Arrange
    const key = 'screens__desktop__light__screens-garden-reader-plantscreen--default';

    // Act
    const boards = variantBoards({ tier: 'screens', key });

    // Assert
    expect(boards).toEqual(tierBoards('screens'));
  });
});

describe('isBoard', () => {
  it('accepts a board that is one of the exports', () => {
    // Act
    const accepted = isBoard('05-pages');

    // Assert
    expect(accepted).toBe(true);
  });

  it('refuses a board that is not one of the exports', () => {
    // Act
    const refused = isBoard('../pages');

    // Assert
    expect(refused).toBe(false);
  });
});

describe('designHref', () => {
  const AFTER = 'main-2026-08-13';

  it('sends an added variant to its screenshot in the after set', () => {
    // Act
    const href = designHref({ key: KEY, bucket: 'added' }, AFTER);

    // No board and no crop: the shot view opens on the story's tile.
    // Assert
    expect(href).toBe(`/set/${AFTER}/shot/${KEY}`);
  });

  // Every other bucket has a before, and a comparison is read against that.
  it.each(['changed', 'unchanged', 'removed', 'errored'] as const)(
    'gives a %s variant no design link',
    (bucket) => {
      // Act
      const href = designHref({ key: KEY, bucket }, AFTER);

      // Assert
      expect(href).toBeNull();
    },
  );
});
