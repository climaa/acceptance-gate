import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { GapPillsCard, PyramidCard } from '@/components/HomeSections';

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
