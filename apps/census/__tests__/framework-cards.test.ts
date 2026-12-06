import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { withFrameworks } from '@/app/_screens/frameworks.ts';
import { FrameworkStatesCards } from '@/components/HomeSections';
import { frameworkStatesOf } from '@/lib/framework-states.ts';
import { sample } from './sample.ts';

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
