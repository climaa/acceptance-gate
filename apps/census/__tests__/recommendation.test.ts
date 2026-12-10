import { describe, expect, it } from 'vitest';

import { readRecommendation } from '@/lib/recommendation.ts';

/** fallow's sentences, each read into the kind and the figures the row and the prompt use. */
describe('readRecommendation', () => {
  it.each([
    [
      'Remove 5 unused exports to reduce surface area (100% dead)',
      { kind: 'unused-exports', count: 5 },
    ],
    [
      'Remove 1 unused export to reduce surface area (25% dead)',
      { kind: 'unused-exports', count: 1 },
    ],
    [
      'Changes with globals.css in 21 commits (59% coupling) without an import, make the dependency explicit or move the shared logic into one module',
      { kind: 'coupling', partner: 'globals.css', commits: 21, share: '59%' },
    ],
    [
      'Changes with lib/home.ts in 8 commits (57.1% coupling) without an import, make the dependency explicit or move the shared logic into one module',
      { kind: 'coupling', partner: 'lib/home.ts', commits: 8, share: '57.1%' },
    ],
    [
      'Split high-impact file (412 LOC), 5 dependents amplify every change',
      { kind: 'split', lines: 412, dependents: 5 },
    ],
    [
      '3 complex functions lack test coverage path, add tests before modifying',
      { kind: 'untested', functions: 3 },
    ],
    ['Break the cycle', { kind: 'other', text: 'Break the cycle' }],
  ])('reads %j', (sentence, expected) => {
    // Arrange & Act
    const read = readRecommendation(sentence);

    // Assert
    expect(read).toEqual(expected);
  });

  it('reads no sentence as none', () => {
    // Arrange & Act
    const read = readRecommendation(undefined);

    // Assert
    expect(read).toEqual({ kind: 'none' });
  });
});
