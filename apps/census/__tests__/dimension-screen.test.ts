import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { DimensionScreen } from '@/components/DimensionScreen';
import { homeView } from '@/lib/home.ts';
import { DIMENSIONS, type Category, type Dimension } from '@/lib/measurement.ts';
import { sample, SAMPLE_DAY } from './sample.ts';

const VIEW = homeView(sample(), SAMPLE_DAY);

const screen = (dimension: Dimension, category: Category | null = null) =>
  renderToStaticMarkup(
    createElement(DimensionScreen, { view: VIEW, dimension, category }),
  );

/** The caps headings of the cards drawn, in order. */
const cards = (html: string) =>
  [...html.matchAll(/census-card__title">([^<]+)</g)].map(([, title]) => title);

/** The name of every coverage row drawn. */
const coverageRows = (html: string) =>
  [...html.matchAll(/ds-coverage-list__key--[^>]*><\/span>([^<]+)</g)].map(
    ([, name]) => name,
  );

describe('a dimension’s page', () => {
  it('titles the page with the dimension', () => {
    // Act
    const html = screen('visual');

    // Assert
    expect(html).toContain('<h1 class="census-title">Visual</h1>');
  });

  it.each([
    ['code', ['Metrics', 'Code coverage by workspace']],
    ['visual', ['Metrics', 'Stories', 'Screen states']],
    ['acceptance', ['Metrics']],
    ['health', ['Metrics', 'Code health', 'Dead code', 'Styling health', 'Hotspots']],
  ] as const)('draws for %s only its own cards', (dimension, expected) => {
    // Act
    const drawn = cards(screen(dimension)).filter(
      (title) => title !== undefined && !['Gaps', 'Notes and caveats'].includes(title),
    );

    // Assert
    expect(drawn).toEqual(expected);
  });

  it.each(DIMENSIONS)('never draws the cards that compare dimensions on %s', (d) => {
    // Act
    const html = screen(d);

    // Assert
    expect(html).not.toContain('census-pyramid');
    expect(html).not.toContain('census-gap-pills');
  });

  it('draws one coverage row, the dimension’s own', () => {
    // Act
    const rows = coverageRows(screen('acceptance'));

    // Assert
    expect(rows).toEqual(['Acceptance']);
  });

  it('lists only the dimension’s gaps', () => {
    // Arrange
    const total = sample().measurement.gaps.filter((g) => g.dimension === 'code').length;

    // Act
    const html = screen('code');

    // Assert
    expect(html.match(/id="gap-/g) ?? []).not.toHaveLength(0);
    expect(html).toContain(`dimension: code`);
    expect(html).not.toMatch(/id="gap-story-missing/);
    expect(total).toBeGreaterThan(0);
  });

  it('says what to do when nothing is measured', () => {
    // Arrange
    const empty = homeView({ state: 'empty' }, 0);

    // Act
    const html = renderToStaticMarkup(
      createElement(DimensionScreen, { view: empty, dimension: 'health' }),
    );

    // Assert
    expect(html).toContain('<h1 class="census-title">Health</h1>');
    expect(html).toContain('No measurement yet');
  });
});
