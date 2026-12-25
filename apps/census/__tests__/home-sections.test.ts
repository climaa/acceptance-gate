import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  DeadCodeCard,
  GapPillsCard,
  HealthCard,
  HealthPair,
  PyramidCard,
} from '@/components/HomeSections';
import { deadCodeView } from '@/lib/dead-code-view.ts';
import { stylingView } from '@/lib/styling-view.ts';
import type { Overview } from '@/lib/overview.ts';
import { sample } from './sample';

const PYRAMID = {
  bands: [
    { dimension: 'code', label: 'Unit · vitest cases', count: 2060 },
    { dimension: 'visual', label: 'Integration · vitest cases', count: 1490 },
    { dimension: 'acceptance', label: 'End to end · scenarios', count: 88 },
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

const DEAD: NonNullable<Overview['dead']> = {
  rows: [{ name: 'Unused types', detail: 'types nothing references', value: '2' }],
  pages: deadCodeView(sample().measurement),
  boundariesConfigured: true,
};

const STYLING: NonNullable<Overview['styling']> = {
  score: 98.7,
  grade: 'A',
  source: 'of 100 · fallow 3.36.0',
  penalties: [],
  findings: [
    { name: 'Token drift', detail: 'raw value where a design token exists', value: '1' },
  ],
  pages: stylingView(sample().measurement)!,
};

const pair = (dead: typeof DEAD | null, styling: typeof STYLING | null) =>
  renderToStaticMarkup(createElement(HealthPair, { dead, styling }));

describe('the dead code and styling health pair', () => {
  it('wraps both cards in one pair, dead code first', () => {
    // Act
    const html = pair(DEAD, STYLING);

    // Assert
    expect(html.match(/ds-pair/g)).toHaveLength(1);
    expect(html.startsWith('<div class="ds-pair">')).toBe(true);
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

describe('the dead code card', () => {
  const card = (data: NonNullable<Overview['dead']>) =>
    renderToStaticMarkup(createElement(DeadCodeCard, { data }));

  it('links its title and each row that lists something, and no other', () => {
    // Arrange
    const rows = [
      { ...DEAD.rows[0]!, href: '/dimension/health/dead-code/types' },
      { name: 'Circular dependencies', detail: 'import cycles', value: '0' },
    ];

    // Act
    const html = card({ ...DEAD, rows, href: '/dimension/health/dead-code' });

    // Assert
    expect(html.match(/href="[^"]+"/g)).toEqual([
      'href="/dimension/health/dead-code"',
      'href="/dimension/health/dead-code/types"',
    ]);
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html).not.toContain('<button');
  });

  it('links nothing where the measurement kept no paths', () => {
    // Act
    const html = card(DEAD);

    // Assert
    expect(html).not.toContain('href=');
    expect(html).not.toContain('census-row-link');
  });

  it('gives the boundaries note a button while none is configured', () => {
    // Act
    const html = card({
      ...DEAD,
      boundariesConfigured: false,
      boundariesPrompt: '/sc:implement propose them',
    });

    // Assert
    expect(html).toContain('aria-label="Copy /sc:implement prompt for boundaries"');
  });

  it('drops the note and its button once boundaries are configured', () => {
    // Act
    const html = card({ ...DEAD, boundariesPrompt: '/sc:implement propose them' });

    // Assert
    expect(html).not.toContain('boundaries');
  });
});

/** The Code health card with no score: a Python-only repository's. */
const UNSCORED = {
  overCeiling: 3,
  source: 'cognitive, over 20 · complexipy 9.0.0',
  penalties: [],
  sparks: [],
};

describe('the code health card with no score', () => {
  it('heads with the functions over the ceiling in place of the score block', () => {
    // Act
    const html = renderToStaticMarkup(createElement(HealthCard, { data: UNSCORED }));

    // Assert
    expect(html).toContain('Over the ceiling');
    expect(html).toMatch(/3 <span class="census-score__grade">over 20<\/span>/);
    expect(html).not.toContain('>Score<');
    expect(html).not.toContain('What costs points');
  });

  it('draws no function profile it was not given', () => {
    // Act
    const html = renderToStaticMarkup(createElement(HealthCard, { data: UNSCORED }));

    // Assert
    expect(html).not.toContain('Function size');
    expect(html).not.toContain('Function parameters');
  });
});
