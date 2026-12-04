import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { TrendCard } from '@/components/TrendCard';

const SERIES = [
  {
    dimension: 'code' as const,
    name: 'Code',
    points: [
      { at: '2026-11-01', value: 20 },
      { at: '2026-11-21', value: 31 },
    ],
  },
];

describe('the trend card', () => {
  it('draws the series it is handed, none of them dimmed', () => {
    // Act
    const html = renderToStaticMarkup(createElement(TrendCard, { series: SERIES }));

    // Assert
    expect(html).toContain('class="ds-trend-chart census-trend"');
    expect(html).not.toContain('census-trend--lit');
  });
});
