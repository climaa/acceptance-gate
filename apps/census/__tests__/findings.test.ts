import { describe, expect, it } from 'vitest';

import { foldItems, splitWords } from '@/lib/findings.ts';

describe('foldItems', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

  it.each([
    [10, false, 10, 0],
    [11, false, 5, 6],
    [11, true, 11, 0],
  ])('of %i rows, opened %s, shows %i and hides %i', (n, open, shown, more) => {
    // Act
    const fold = foldItems(rows(n), open);

    // Assert
    expect([fold.shown.length, fold.more]).toEqual([shown, more]);
  });
});

describe('splitWords', () => {
  it('names the priorities that have findings, highest first', () => {
    // Act & Assert
    expect(splitWords({ high: 1, medium: 0, low: 4, verify: 2 })).toBe(
      '1 high · 4 low · 2 to verify',
    );
  });
});
