import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { DimensionScreen } from '@/components/DimensionScreen';
import { HomeScreen } from '@/components/HomeScreen';
import { homeView } from '@/lib/home.ts';
import type { Category, Dimension } from '@/lib/measurement.ts';
import { sample, SAMPLE_DAY } from './sample.ts';

/** A category's pages, drawn from that category's own view as the routes do. */
const home = (category: Category) =>
  renderToStaticMarkup(
    createElement(HomeScreen, {
      view: homeView(sample(), SAMPLE_DAY, category),
      category,
    }),
  );

const page = (dimension: Dimension, category: Category) =>
  renderToStaticMarkup(
    createElement(DimensionScreen, {
      view: homeView(sample(), SAMPLE_DAY, category),
      dimension,
      category,
    }),
  );

/** The caps headings of the cards drawn, in order. */
const cards = (html: string) =>
  [...html.matchAll(/census-card__title">([^<]+)</g)].map(([, title]) => title);

const title = (html: string) => /<h1[^>]*>([^<]+)<\/h1>/.exec(html)?.[1];

/** The count beside the gap list's heading. */
const gapCount = (html: string) =>
  /census-gaps-title[^>]*>Gaps <[^>]+>(\d+)</.exec(html)?.[1];

describe('a category’s page', () => {
  it('titles the page with the category and says what it is kept to', () => {
    // Act
    const html = home('apps');

    // Assert
    expect(title(html)).toBe('apps');
    expect(html).toContain('Coverage of apps');
    expect(html).not.toContain('Repository coverage');
    expect(html).toContain('What this repository&#x27;s apps have covered');
  });

  it('draws the cards the category has figures for, and none the repository alone has', () => {
    // Act
    const drawn = cards(home('apps'));

    // Assert
    expect(drawn).toEqual(
      expect.arrayContaining([
        'Metrics',
        'Stories',
        'Screen states · Next.js',
        'Hotspots',
      ]),
    );
    for (const whole of ['Testing pyramid', 'Code health', 'Dead code', 'Styling health'])
      expect(drawn).not.toContain(whole);
  });

  it('drops a card the category has nothing for', () => {
    // Act
    const drawn = cards(home('scripts'));

    // Assert
    expect(drawn).not.toContain('Stories');
    expect(drawn).not.toContain('Screen states · Next.js');
    expect(drawn).toContain('Hotspots');
  });

  it('lists the category’s gaps alone, under a chip that leads back to the home', () => {
    // Act
    const html = home('packages');

    // Assert
    expect(gapCount(html)).toBe('4');
    expect(html).toContain('href="/" aria-label="Remove category: packages"');
  });
});

describe('a dimension’s page of a category', () => {
  it('titles the page with both', () => {
    // Act & Assert
    expect(title(page('code', 'apps'))).toBe('Code · apps');
  });

  it('keeps the dimension’s own cards to the category', () => {
    // Act
    const drawn = cards(page('visual', 'apps'));

    // Assert
    expect(drawn).toEqual(['Metrics', 'Stories', 'Screen states · Next.js']);
  });

  it('lists the gaps of both, each chip removing one', () => {
    // Act
    const html = page('code', 'apps');

    // Assert
    expect(gapCount(html)).toBe('4');
    expect(html).toContain('href="/category/apps" aria-label="Remove dimension: code"');
    expect(html).toContain('href="/dimension/code" aria-label="Remove category: apps"');
  });

  it('says in one line that the dimension measures nothing there, with no card under it', () => {
    // Act
    const html = page('acceptance', 'packages');

    // Assert
    expect(html).toContain(
      'Acceptance measures nothing in this repository&#x27;s packages.',
    );
    expect(cards(html)).toEqual([]);
    expect(gapCount(html)).toBe('0');
  });

  it('says no such line while a card or a gap is left', () => {
    // Act & Assert
    expect(page('health', 'scripts')).not.toContain('measures nothing');
  });
});
