import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AboutLoading from '../app/about/loading';
import HomeLoading from '../app/(home)/loading';
import TagLoading from '../app/tags/[tag]/loading';

/**
 * Route-level loading states render no props (Next calls `loading.tsx` bare)
 * and are Server Components, so `renderToStaticMarkup` is enough — no jsdom,
 * matching the `environment: 'node'` every other suite here runs under.
 *
 * Shallow on purpose: what a placeholder LOOKS like is the differ's
 * (CODING_STANDARDS: appearance never gets a unit test). This pins the count of
 * placeholder shapes, which is what would silently drop to zero if a loading
 * module regressed to an empty shell.
 */
const render = (Component: () => ReactElement) =>
  renderToStaticMarkup(createElement(Component));

/**
 * Elements carrying `className` among their classes. Whole classes, not a
 * substring: `ds-skeleton-group` wraps the stacked lines and would otherwise
 * count as a shape of its own.
 */
const countByClass = (html: string, className: string) =>
  (html.match(/class="[^"]*"/g) ?? []).filter((attribute) =>
    attribute.split(/["\s]+/).includes(className),
  ).length;

const skeletonCount = (html: string) => countByClass(html, 'ds-skeleton');

const cardCount = (html: string) => countByClass(html, 'ds-card');

describe('/tags/[tag]/loading', () => {
  it('renders a heading block plus three card-shaped skeletons', () => {
    const html = render(TagLoading);

    expect(cardCount(html)).toBe(3);
    // The heading, plus six shapes per card: title, two description lines,
    // meta line and two tags.
    expect(skeletonCount(html)).toBe(19);
  });
});

describe('/loading', () => {
  it('renders the hero and four card-shaped skeletons for the latest posts', () => {
    const html = render(HomeLoading);

    expect(cardCount(html)).toBe(4);
    // Title, three lead lines, the thesis and the section heading, plus six
    // shapes per card.
    expect(skeletonCount(html)).toBe(30);
  });
});

describe('/about/loading', () => {
  it('renders a title above the body lines', () => {
    const html = render(AboutLoading);

    // Title plus eight body lines.
    expect(skeletonCount(html)).toBe(9);
  });
});
