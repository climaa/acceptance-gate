import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { DimensionScreen } from '@/components/DimensionScreen';
import { HomeScreen } from '@/components/HomeScreen';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample.ts';

/**
 * What `Copy Markdown` is handed on each page. The button keeps its text out of
 * the markup, so a stand-in writes it where a test can read it.
 */
vi.mock('@/components/CopyButton', () => ({
  CopyButton: ({ text, children }: { text: string; children: ReactNode }) =>
    createElement('button', { 'data-copies': text }, children),
}));

const VIEW = homeView(sample(), SAMPLE_DAY);

/**
 * The `## Label (n)` headings of the checklist the page's button copies. A gap
 * row has a copy button too, for its prompt; the checklist is the one that
 * opens with the census's title.
 */
const sections = (html: string) => {
  const copied =
    [...html.matchAll(/data-copies="([^"]*)"/g)]
      .map(([, text]) => text ?? '')
      .find((text) => text.startsWith('# Census')) ?? '';
  return [...copied.matchAll(/## (\w+) \(/g)].map(([, label]) => label);
};

describe('Copy Markdown', () => {
  it('copies every dimension’s gaps on the home', () => {
    // Act
    const html = renderToStaticMarkup(createElement(HomeScreen, { view: VIEW }));

    // Assert
    expect(sections(html)).toEqual(['Code', 'Visual', 'Acceptance']);
  });

  it.each([
    ['code', ['Code']],
    ['visual', ['Visual']],
    ['acceptance', ['Acceptance']],
    ['health', []],
  ] as const)('copies only %s’s gaps on its page', (dimension, expected) => {
    // Act
    const html = renderToStaticMarkup(
      createElement(DimensionScreen, { view: VIEW, dimension }),
    );

    // Assert
    expect(sections(html)).toEqual(expected);
  });
});
