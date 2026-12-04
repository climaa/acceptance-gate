import { describe, expect, it } from 'vitest';

import {
  DIMENSION_SUBTITLE,
  narrowMarkdown,
  narrowOverview,
  ownSections,
} from '@/lib/dimension-view.ts';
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
      visual: ['stories', 'states'],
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
      code: ['code'],
      visual: ['visual', 'unstoried', 'loading'],
      acceptance: ['acceptance'],
      health: ['health', 'score'],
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
    expect(
      DIMENSIONS.map((d) => DIMENSION_SUBTITLE[d].toLowerCase().includes(`${d} gap`)),
    ).toEqual([true, true, true, true]);
  });
});

describe('narrowMarkdown', () => {
  const HEAD = '# Census · climaa/acceptance-gate · 0514dc9 · 20 Nov 2026';
  const markdown =
    [HEAD, '## Code (2)\n\n- [ ] one\n- [ ] two', '## Visual (1)\n\n- [ ] three'].join(
      '\n\n',
    ) + '\n';

  it('keeps the title and the dimension’s own section', () => {
    expect(narrowMarkdown(markdown, 'visual')).toBe(
      `${HEAD}\n\n## Visual (1)\n\n- [ ] three\n`,
    );
  });

  it('keeps every line of a section with several gaps', () => {
    expect(narrowMarkdown(markdown, 'code')).toBe(
      `${HEAD}\n\n## Code (2)\n\n- [ ] one\n- [ ] two\n`,
    );
  });

  it('is the title alone for a dimension with no gaps', () => {
    expect(narrowMarkdown(markdown, 'health')).toBe(`${HEAD}\n`);
  });

  it('narrows the sample’s own checklist to as many lines as the dimension has gaps', () => {
    // Arrange
    const whole = overview();
    const code = whole.gaps.filter((gap) => gap.dimension === 'code').length;

    // Act
    const narrowed = narrowMarkdown(whole.exports.markdown, 'code');

    // Assert
    expect(narrowed.match(/^- \[ \] /gm)).toHaveLength(code);
    expect(narrowed).not.toContain('## Visual');
  });
});
