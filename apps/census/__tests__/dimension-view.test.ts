import { describe, expect, it } from 'vitest';

import { DIMENSION_SUBTITLE, narrowOverview, ownSections } from '@/lib/dimension-view.ts';
import { DIMENSIONS } from '@/lib/measurement.ts';
import { overviewOf } from '@/lib/overview.ts';
import { sample } from './sample';

const overview = () => {
  const { measurement, history } = sample();
  return overviewOf(measurement, history);
};

describe('ownSections', () => {
  it('gives each dimension the cards that are its alone', () => {
    // Act
    const own = Object.fromEntries(DIMENSIONS.map((d) => [d, ownSections(d)]));

    // Assert
    expect(own).toEqual({
      code: ['testPyramid', 'codeCoverage'],
      visual: ['stories'],
      acceptance: [],
      health: ['health', 'dead', 'styling', 'hotspots'],
    });
  });

  it('hands no card to two dimensions', () => {
    // Act
    const all = DIMENSIONS.flatMap((d) => ownSections(d));

    // Assert
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('narrowOverview', () => {
  it.each(DIMENSIONS)('keeps %s to its one coverage row and its one series', (d) => {
    // Act
    const narrowed = narrowOverview(overview(), d);

    // Assert
    expect(narrowed.coverage.map((row) => row.dimension)).toEqual([d]);
    expect(narrowed.trend.map((series) => series.dimension)).toEqual([d]);
  });

  it('keeps the metric rows that belong to the dimension, by key', () => {
    // Act
    const keys = Object.fromEntries(
      DIMENSIONS.map((d) => [d, narrowOverview(overview(), d).metrics.map((r) => r.key)]),
    );

    // Assert
    expect(keys).toEqual({
      code: ['code', 'gaps-code'],
      visual: ['visual', 'unstoried', 'loading', 'gaps-visual'],
      acceptance: ['acceptance', 'gaps-acceptance'],
      health: ['health', 'score', 'gaps-health'],
    });
  });

  it('leaves no metric row without a page', () => {
    // Arrange
    const all = overview().metrics;

    // Act
    const kept = DIMENSIONS.flatMap((d) => narrowOverview(overview(), d).metrics);

    // Assert
    expect(kept).toHaveLength(all.length);
  });

  it('keeps the alert only on the page of the dimension it is about', () => {
    // Act
    const tones = Object.fromEntries(
      DIMENSIONS.map((d) => [
        d,
        narrowOverview(overview(), d).summary.highlights.map((h) => h.tone),
      ]),
    );

    // Assert
    expect(tones).toEqual({
      code: ['code'],
      visual: ['alert'],
      acceptance: ['acceptance'],
      health: ['health'],
    });
  });

  it('links a line to another page, never to the page it is on', () => {
    // Act
    const hrefs = Object.fromEntries(
      DIMENSIONS.map((d) => [
        d,
        narrowOverview(overview(), d).summary.highlights.map((h) => h.href),
      ]),
    );

    // Assert: the alert names one workspace, so it still leads to its gaps
    expect(hrefs).toEqual({
      code: [undefined],
      visual: ['/visual-diff-ui#census-gaps-title'],
      acceptance: [undefined],
      health: [undefined],
    });
  });

  it('keeps the summary’s caption', () => {
    // Arrange
    const whole = overview();

    // Act
    const narrowed = narrowOverview(whole, 'code');

    // Assert
    expect(narrowed.summary.caption).toBe(whole.summary.caption);
  });
});

describe('DIMENSION_SUBTITLE', () => {
  it('names its own dimension’s gaps on every page', () => {
    // Act & Assert
    expect(
      DIMENSIONS.map((d) => DIMENSION_SUBTITLE[d].toLowerCase().includes(`${d} gap`)),
    ).toEqual([true, true, true, true]);
  });
});
