import { describe, expect, it } from 'vitest';

import {
  asPercent,
  driftedStories,
  mismatched,
  TILE_MISMATCH,
  tileBands,
  tileRows,
  type TileScore,
} from '@/lib/collect/tiles.ts';

const score = (distance: number, sizeDelta: string | null = null): TileScore => ({
  board: '01-atoms',
  distance,
  sizeDelta,
});

describe('asPercent', () => {
  it('keeps one decimal and clamps to 0–100', () => {
    // Act
    const values = [0.12345, 1.5, -0.2].map(asPercent);

    // Assert
    expect(values).toEqual([12.3, 100, 0]);
  });
});

describe('tileRows', () => {
  it("keeps the workspace's stories, farthest first, a size change named", () => {
    // Arrange
    const scores = new Map([
      ['atoms__desktop__light__atoms-badge--accent', score(0.02)],
      ['atoms__desktop__dark__atoms-badge--accent', score(0.6, '10×10 → 10×12')],
      ['screens__desktop__light__screens-blog-index--sample', score(0.9)],
    ]);

    // Act
    const rows = tileRows(scores, new Set(['atoms-badge--accent']));

    // Assert
    expect(rows).toEqual([
      {
        key: 'atoms__desktop__dark__atoms-badge--accent',
        board: '01-atoms',
        distance: 60,
        sizeDelta: '10×10 → 10×12',
      },
      {
        key: 'atoms__desktop__light__atoms-badge--accent',
        board: '01-atoms',
        distance: 2,
      },
    ]);
  });

  it('orders equal distances by key', () => {
    // Arrange
    const scores = new Map([
      ['b__x', score(0)],
      ['a__x', score(0)],
    ]);

    // Act
    const rows = tileRows(scores, new Set(['x']));

    // Assert
    expect(rows.map((row) => row.key)).toEqual(['a__x', 'b__x']);
  });
});

describe('driftedStories', () => {
  it('names the story of each screenshot past the line, once, whatever its tier, viewport or theme', () => {
    // Arrange
    const scores = new Map([
      ['screens__desktop__light__screens-app-home--sample', score(0.772)],
      ['screens__mobile__dark__screens-app-home--sample', score(0.512)],
      ['atoms__desktop__light__atoms-badge--neutral', score(0.5)],
      ['atoms__desktop__dark__atoms-themetoggle--default', score(1)],
    ]);

    // Act
    const drifted = driftedStories(scores);

    // Assert
    expect([...drifted]).toEqual([
      'screens-app-home--sample',
      'atoms-themetoggle--default',
    ]);
  });
});

describe('mismatched', () => {
  it('is past the line, never on it', () => {
    // Act
    const verdicts = [TILE_MISMATCH, TILE_MISMATCH + 0.1].map((distance) =>
      mismatched({ distance }),
    );

    // Assert
    expect(verdicts).toEqual([false, true]);
  });
});

describe('tileBands', () => {
  it('counts each row in the one band its distance falls in', () => {
    // Arrange
    const rows = [0, 5, 5.1, 25, 50, 50.1, 100].map((distance) => ({ distance }));

    // Act
    const bands = tileBands(rows);

    // Assert
    expect(bands.map((band) => band.count)).toEqual([2, 2, 1, 2]);
  });
});
