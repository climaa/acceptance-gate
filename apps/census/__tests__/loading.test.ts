import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import HomeLoading from '../app/loading';
import WorkspaceLoading from '../app/[workspace]/loading';
import DimensionLoading from '../app/dimension/[dimension]/loading';

/**
 * Shallow on purpose, as the blog's loading suite is: what a placeholder looks
 * like is the differ's. This pins the count of shapes, which is what would drop
 * to zero if a loading module regressed to an empty shell.
 */
const render = (Component: () => ReactElement) =>
  renderToStaticMarkup(createElement(Component));

/** Elements carrying `className` among their whole classes. */
const countByClass = (html: string, className: string) =>
  (html.match(/class="[^"]*"/g) ?? []).filter((attribute) =>
    attribute.split(/["\s]+/).includes(className),
  ).length;

describe('/loading', () => {
  it('renders the intro above four card-shaped skeletons', () => {
    const html = render(HomeLoading);

    expect(countByClass(html, 'census-main')).toBe(1);
    expect(countByClass(html, 'ds-card')).toBe(4);
    // Three intro lines, plus three shapes per card.
    expect(countByClass(html, 'ds-skeleton')).toBe(15);
  });
});

describe('/[workspace]/loading', () => {
  it('renders the intro, four dimension tiles and two cards', () => {
    const html = render(WorkspaceLoading);

    expect(countByClass(html, 'census-workspace')).toBe(1);
    expect(countByClass(html, 'ds-card')).toBe(6);
    // Three intro lines, plus three shapes per tile and per card.
    expect(countByClass(html, 'ds-skeleton')).toBe(21);
  });
});

describe('/dimension/[dimension]/loading', () => {
  it('renders the intro above three card-shaped skeletons', () => {
    const html = render(DimensionLoading);

    expect(countByClass(html, 'census-main')).toBe(1);
    expect(countByClass(html, 'ds-card')).toBe(3);
    // Three intro lines, plus three shapes per card.
    expect(countByClass(html, 'ds-skeleton')).toBe(12);
  });
});
