import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { withFrameworks } from '@/app/_screens/frameworks.ts';
import { DimensionScreen } from '@/components/DimensionScreen';
import { FrameworkStatesCards } from '@/components/HomeSections';
import { frameworkStatesOf } from '@/lib/framework-states.ts';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample.ts';

/** The caps headings of the cards drawn, in order. */
const cards = (html: string) =>
  [...html.matchAll(/census-card__title">([^<]+)</g)].map(([, title]) => title);

/** Each `ds-pair` row's card titles. */
const pairs = (html: string) =>
  html
    .split(/<div class="(?=[^"]*\bds-pair\b)[^"]*">/)
    .slice(1)
    .map((row) => cards(row).slice(0, 2));

describe('FrameworkStatesCards', () => {
  it('sets the cards two to a row and leaves an odd last one alone', () => {
    // Arrange
    const { measurement, map } = withFrameworks(sample());
    const data = frameworkStatesOf(measurement, map);

    // Act
    const html = renderToStaticMarkup(
      createElement(FrameworkStatesCards, { cards: data }),
    );

    // Assert
    expect(pairs(html)).toEqual([
      ['Screen states · Next.js Pages', 'Screen states · Expo Router'],
    ]);
    expect(cards(html).at(-1)).toBe('Screen states · SPA');
  });

  it('draws nothing when no other framework is measured', () => {
    // Act
    const html = renderToStaticMarkup(createElement(FrameworkStatesCards, { cards: [] }));

    // Assert
    expect(html).toBe('');
  });
});

describe('the Frameworks story’s page', () => {
  it('draws every Screen states card on Visual, the App Router’s first', () => {
    // Arrange
    const view = homeView(withFrameworks(sample()), SAMPLE_DAY);

    // Act
    const html = renderToStaticMarkup(
      createElement(DimensionScreen, { view, dimension: 'visual' }),
    );

    // Assert
    expect(cards(html).filter((t) => t?.startsWith('Screen states'))).toEqual([
      'Screen states · Next.js',
      'Screen states · Next.js Pages',
      'Screen states · Expo Router',
      'Screen states · SPA',
    ]);
    expect(html).toContain('8 routes without error');
    expect(html).toContain('mobile: /, /availability, /me');
  });
});
