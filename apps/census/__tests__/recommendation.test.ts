import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Measurement } from '@/lib/measurement.ts';
import { readRecommendation } from '@/lib/recommendation.ts';

/** The measurement this repository commits, as the census page reads it. */
const committed = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, '..', 'measurement.json'), 'utf8'),
) as Measurement;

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
    [
      'Remove 2 unused exports and 3 unused types to reduce surface area (40% dead)',
      {
        kind: 'other',
        text: 'Remove 2 unused exports and 3 unused types to reduce surface area (40% dead)',
      },
    ],
    [
      'Split high-impact file (412 LOC), 5 dependents amplify every change; extract its helpers first',
      {
        kind: 'other',
        text: 'Split high-impact file (412 LOC), 5 dependents amplify every change; extract its helpers first',
      },
    ],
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

/**
 * Every sentence the committed measurement holds is one the reader knows, whole.
 * A fallow upgrade that rewords any part of one fails here, at the re-measure,
 * instead of quietly turning a row's prompt into the sentence verbatim.
 */
describe('the committed measurement', () => {
  it('holds no refactor target whose recommendation the reader does not know', () => {
    // Arrange
    const sentences = committed.health.refactorTargets.flatMap((t) =>
      t.recommendation === undefined ? [] : [t.recommendation],
    );

    // Act
    const unknown = sentences.filter((s) => readRecommendation(s).kind === 'other');

    // Assert
    expect(sentences.length).toBeGreaterThan(0);
    expect(unknown).toEqual([]);
  });
});
