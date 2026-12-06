import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { GapPillsCard, HealthPair, PyramidCard } from '@/components/HomeSections';

const PYRAMID = {
  bands: [
    { dimension: 'code', label: 'Code · vitest cases', count: 3550 },
    { dimension: 'visual', label: 'Visual · screenshots', count: 286 },
    { dimension: 'acceptance', label: 'Acceptance · scenarios', count: 88 },
  ],
} as const;

const GAP_PILLS = {
  caption: '23 gaps, each one an issue to file.',
  gaps: [
    { dimension: 'visual', label: 'visual', count: 12 },
    { dimension: 'code', label: 'code', count: 9 },
  ],
} as const;

const pyramid = () =>
  renderToStaticMarkup(
    createElement(PyramidCard, { data: { bands: [...PYRAMID.bands] } }),
  );

const gapPills = () =>
  renderToStaticMarkup(
    createElement(GapPillsCard, {
      data: { caption: GAP_PILLS.caption, gaps: [...GAP_PILLS.gaps] },
    }),
  );

describe('the home cards that compare the dimensions', () => {
  it('draws every band of the pyramid at full strength', () => {
    // Act
    const html = pyramid();

    // Assert
    expect(html.match(/ds-test-pyramid__band /g)).toHaveLength(3);
    expect(html).not.toContain('data-lit');
  });

  it('draws every pill at full strength', () => {
    // Act
    const html = gapPills();

    // Assert
    expect(html).toContain('ds-gap-pills');
    expect(html).not.toContain('data-lit');
  });
});

const DEAD = {
  rows: [{ name: 'Unused types', detail: 'types nothing references', value: '2' }],
  boundariesConfigured: true,
};

const STYLING = {
  score: 98.7,
  grade: 'A',
  source: 'of 100 · fallow 3.36.0',
  penalties: [],
  findings: [
    { name: 'Token drift', detail: 'raw value where a design token exists', value: '1' },
  ],
};

const pair = (dead: typeof DEAD | null, styling: typeof STYLING | null) =>
  renderToStaticMarkup(createElement(HealthPair, { dead, styling }));

describe('the dead code and styling health pair', () => {
  it('wraps both cards in one pair, dead code first', () => {
    // Act
    const html = pair(DEAD, STYLING);

    // Assert
    expect(html.match(/census-pair/g)).toHaveLength(1);
    expect(html.startsWith('<div class="ds-pair census-pair">')).toBe(true);
    expect(html.indexOf('Dead code')).toBeLessThan(html.indexOf('Styling health'));
  });

  it('draws dead code alone, unwrapped, when styling was not measured', () => {
    // Act
    const html = pair(DEAD, null);

    // Assert
    expect(html).not.toContain('ds-pair');
    expect(html).toContain('Dead code');
    expect(html).not.toContain('Styling health');
  });

  it('draws nothing when neither was measured', () => {
    // Act
    const html = pair(null, null);

    // Assert
    expect(html).toBe('');
  });
});
