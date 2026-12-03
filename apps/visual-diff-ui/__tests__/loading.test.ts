import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ConsoleLoading from '../app/loading';
import ReportLoading from '../app/report/[id]/loading';
import ComparisonLoading from '../app/report/[id]/compare/[key]/loading';
import SetLoading from '../app/set/[label]/loading';
import ShotLoading from '../app/set/[label]/shot/[key]/loading';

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
  it('renders two console columns of panel-shaped skeletons', () => {
    const html = render(ConsoleLoading);

    expect(countByClass(html, 'vd-console__column')).toBe(2);
    expect(countByClass(html, 'vd-panel')).toBe(4);
    // A title per panel, plus fifteen rows between them.
    expect(countByClass(html, 'ds-skeleton')).toBe(19);
  });
});

describe('/report/[id]/loading and /report/[id]/compare/[key]/loading', () => {
  it('renders the same report-shaped skeleton on both routes', () => {
    expect(render(ReportLoading)).toBe(render(ComparisonLoading));
  });

  it('renders the header above two story cards', () => {
    const html = render(ReportLoading);

    expect(countByClass(html, 'vd-card')).toBe(2);
    // Back link, heading and two fact lines, plus three lines per card.
    expect(countByClass(html, 'ds-skeleton')).toBe(10);
  });
});

describe('/set/[label]/loading', () => {
  it('renders the header above two tiers of thumbnails', () => {
    const html = render(SetLoading);

    // Back link, heading and two fact lines, then a title and four
    // thumbnails per tier.
    expect(countByClass(html, 'ds-skeleton')).toBe(14);
  });
});

describe('/set/[label]/shot/[key]/loading', () => {
  it('renders the head row, the note and the screenshot', () => {
    const html = render(ShotLoading);

    // Back link and variant key, the note, the screenshot.
    expect(countByClass(html, 'ds-skeleton')).toBe(4);
  });
});
