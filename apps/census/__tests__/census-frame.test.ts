import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { CensusFrame } from '@/components/CensusFrame';
import type { HomeFilter } from '@/lib/filter.ts';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample';

/**
 * What the root layout draws around every page: the shell, the measurement band
 * under its top bar, then the page. `renderToStaticMarkup` mounts no App Router,
 * so `next/navigation` answers for the home, the one route both frames read.
 */
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

const measured = homeView(sample(), SAMPLE_DAY);
const PAGE = createElement('main', { id: 'page' });

/** The label of every selected segment in the band, in DOM order: each is a link to its page. */
const pressed = (html: string) =>
  [
    ...html.matchAll(
      /<a[^>]*ds-segmented__segment[^>]*aria-current="page"[^>]*>(.*?)<\/a>/g,
    ),
  ].map(([, label]) => label);

/** Where every segment of the strip labelled `label` leads, in DOM order. */
const hrefsOf = (html: string, label: string) => {
  const strip = new RegExp(`aria-label="${label}"[^>]*>(.*?)</div>`).exec(html)?.[1];
  return [...(strip ?? '').matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
};

// Called rather than handed to `createElement`: it keeps no state of its own,
// and its props type requires the `children` lint wants kept out of props.
const RELEASE = {
  version: '1.0.0',
  href: 'https://blog.carloslima.dev/changelog?utm_source=census#v1.0.0',
  notes: 'release notes',
};
const frame = (view = measured, filter?: HomeFilter) =>
  renderToStaticMarkup(
    CensusFrame({ view, ...(filter && { filter }), release: RELEASE, children: PAGE }),
  );

describe('the frame around a page', () => {
  it('names its release at the sidebar’s foot, linked to the changelog', () => {
    // Arrange · Act
    const html = frame();

    // Assert
    const nav = html.indexOf('aria-label="Sidebar"');
    const link = html.indexOf(`href="${RELEASE.href}"`);
    expect(link).toBeGreaterThan(nav);
    expect(html).toContain('v1.0.0');
  });

  it('draws the band inside the shell, between the top bar and the page', () => {
    // Arrange · Act
    const html = frame();

    // Assert
    const shell = html.indexOf('class="census-shell"');
    const band = html.indexOf('class="census-bar census-bar--filters"');
    const page = html.indexOf('<main id="page">');
    expect(shell).toBeGreaterThanOrEqual(0);
    expect(band).toBeGreaterThan(shell);
    expect(page).toBeGreaterThan(band);
  });

  it('dates the measurement it was handed', () => {
    // Arrange
    if (measured.state !== 'measured') throw new Error('the sample is measured');

    // Act
    const html = frame();

    // Assert
    expect(html).toContain(`>${measured.meta.commit.short}</a>`);
  });

  it('names the measured repository in the sidebar brand', () => {
    // Arrange
    const local = { ...measured, repoName: 'landing-lab' };

    // Act
    const html = frame(local);

    // Assert
    expect(html).toContain('<span class="ds-sidebar__repository">landing-lab</span>');
  });

  it('filters nothing when no filter is passed', () => {
    // Arrange · Act
    const unfiltered = frame();

    // Assert
    // The wide dimension strip, the narrow one, then the category strip.
    expect(pressed(unfiltered)).toEqual(['All 57', 'All', 'All']);
    expect(unfiltered).toBe(frame(measured, { dimension: null, category: null }));
  });

  it("names the wide strip's counts as gaps, in a word before it and in its label", () => {
    // Arrange · Act
    const html = frame();

    // Assert
    const group = html.indexOf('<div class="census-bar__gaps">');
    const word = html.indexOf('>Gaps</span>', group);
    const strip = html.indexOf('aria-label="Gaps by dimension"', group);
    expect(group).toBeGreaterThanOrEqual(0);
    expect(word).toBeGreaterThan(group);
    expect(strip).toBeGreaterThan(word);
  });

  it('hands the filter it was given to the band', () => {
    // Arrange
    const filter: HomeFilter = { dimension: 'code', category: null };

    // Act
    const html = frame(measured, filter);

    // Assert
    expect(pressed(html)).toEqual(['Code 9', 'Code', 'All']);
  });

  it('presses the category the filter names, and counts its gaps alone', () => {
    // Arrange
    const filter: HomeFilter = { dimension: 'visual', category: 'apps' };

    // Act
    const html = frame(measured, filter);

    // Assert
    expect(pressed(html)).toEqual(['Visual 45', 'Visual', 'apps']);
  });

  it('links each segment to its page, keeping the other filter', () => {
    // Arrange
    const filter: HomeFilter = { dimension: 'code', category: 'apps' };

    // Act
    const html = frame(measured, filter);

    // Assert
    expect(hrefsOf(html, 'Category')).toEqual([
      '/dimension/code',
      '/dimension/code/category/packages',
      '/dimension/code/category/apps',
      '/dimension/code/category/scripts',
    ]);
    expect(hrefsOf(html, 'Gaps by dimension')).toEqual([
      '/category/apps',
      '/dimension/code/category/apps',
      '/dimension/visual/category/apps',
      '/dimension/acceptance/category/apps',
      '/dimension/health/category/apps',
    ]);
  });

  it('draws no button in the band: every choice is an address', () => {
    expect(frame()).not.toMatch(/<div class="census-bar[^"]*">.*?<button/s);
  });

  it('keeps the band, empty, around the page when nothing is measured', () => {
    // Arrange
    const empty = homeView({ state: 'empty' }, SAMPLE_DAY);

    // Act
    const html = frame(empty);

    // Assert
    expect(html).toContain('<div class="census-bar"></div><main id="page"></main>');
  });
});
