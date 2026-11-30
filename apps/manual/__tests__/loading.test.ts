import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import IndexLoading from '../app/loading';
import SlugLoading from '../app/[slug]/loading';
import StartLoading from '../app/start/loading';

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
  it('renders the header, the start card, three page cards and the about section', () => {
    const html = render(IndexLoading);

    expect(countByClass(html, 'manual-start')).toBe(1);
    expect(countByClass(html, 'ds-card')).toBe(4);
    // Title and three lead lines, four shapes per card, then the about
    // heading and three lines.
    expect(countByClass(html, 'ds-skeleton')).toBe(24);
  });
});

describe('/[slug]/loading and /start/loading', () => {
  it('renders the same header-above-cards skeleton on both routes', () => {
    expect(render(SlugLoading)).toBe(render(StartLoading));
  });

  it('renders the header above three card-shaped skeletons', () => {
    const html = render(SlugLoading);

    expect(countByClass(html, 'ds-card')).toBe(3);
    // Title and three lead lines, plus four shapes per card.
    expect(countByClass(html, 'ds-skeleton')).toBe(16);
  });
});
