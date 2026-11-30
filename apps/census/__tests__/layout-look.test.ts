import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import RootLayout, { generateMetadata } from '@/app/layout';
import { THEME_SCRIPT } from '@/app/theme';

/**
 * What the layout puts in `<head>`: the theme script, and with
 * `CENSUS_DATA_DIR` naming a look, the measured repository's sheet after it.
 * Unset, the head is exactly what it was before a child could wear its own look,
 * which is what keeps the deployed site and every baseline where they are.
 * The frames stand in for themselves, as in `analytics.test.ts`.
 */
vi.mock('@/components/CensusFrame', () => ({
  CensusFrame: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/components/Filtered', () => ({
  FilteredFrame: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/app/home-view', () => ({
  loadHomeView: async () => ({ repoName: 'portafolio' }),
}));

const head = async () => {
  const html = renderToStaticMarkup(
    await RootLayout({ children: createElement('main') }),
  );
  return html.slice(html.indexOf('<head>'), html.indexOf('</head>') + '</head>'.length);
};

let data: string | undefined;
afterEach(() => {
  vi.unstubAllEnvs();
  if (data) rmSync(data, { recursive: true, force: true });
  data = undefined;
});

describe('the layout head', () => {
  it('is the theme script alone with CENSUS_DATA_DIR unset', async () => {
    vi.stubEnv('CENSUS_DATA_DIR', undefined);

    expect(await head()).toBe(`<head><script>${THEME_SCRIPT}</script></head>`);
  });

  it("serves the measured repository's look after the theme script", async () => {
    data = mkdtempSync(path.join(tmpdir(), 'census-data-'));
    mkdirSync(path.join(data, 'look'));
    writeFileSync(
      path.join(data, 'look', 'tokens.css'),
      ':root { --color-accent: #0a7ea4; }',
    );
    vi.stubEnv('CENSUS_DATA_DIR', data);

    expect(await head()).toBe(
      `<head><script>${THEME_SCRIPT}</script><style>:root { --color-accent: #0a7ea4; }</style></head>`,
    );
  });
});

describe('the layout title', () => {
  // What a page with no title of its own (the 404) still shows in its tab.
  it('names the measured repository', async () => {
    const metadata = await generateMetadata();

    expect(metadata.title).toBe('Census · portafolio');
  });
});
