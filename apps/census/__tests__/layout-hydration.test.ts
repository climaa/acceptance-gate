// @vitest-environment jsdom
import { act, createElement, type ReactElement, type ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RootLayout from '@/app/layout';

/**
 * A browser extension writes on `<body>` before React hydrates the document:
 * Grammarly adds the two attributes below. React reports what it finds on the
 * console, so that is where the test looks. The frame stands in for itself, as
 * in `layout-look.test.ts`.
 */
vi.mock('@/components/Filtered', () => ({
  FilteredFrame: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/app/home-view', () => ({
  loadHomeView: async () => ({ repoName: 'portafolio' }),
}));

const pageOf = (id: string): Promise<ReactElement> =>
  RootLayout({ children: createElement('main', { id }) });

/** Hydrate `client` over the server's markup, and return what React reported. */
const reportsOf = async (
  server: ReactElement,
  client: ReactElement,
  extension: () => void,
): Promise<string[]> => {
  const parsed = new DOMParser().parseFromString(
    `<!DOCTYPE html>${renderToString(server)}`,
    'text/html',
  );
  document.replaceChild(
    document.importNode(parsed.documentElement, true),
    document.documentElement,
  );
  extension();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});

  const root = await act(async () => hydrateRoot(document, client));
  const reports = error.mock.calls.map(([message]) => String(message));
  act(() => root.unmount());

  return reports.filter((report) => /hydrat/i.test(report));
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('CENSUS_DATA_DIR', undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the layout, hydrated', () => {
  it('accepts the attributes an extension writes on <body>', async () => {
    // Arrange
    const page = await pageOf('same');

    // Act
    const reports = await reportsOf(page, page, () => {
      document.body.setAttribute('data-new-gr-c-s-check-loaded', '14.1356.0');
      document.body.setAttribute('data-gr-ext-installed', '');
    });

    // Assert
    expect(reports).toEqual([]);
  });

  it('still reports a mismatch in the page itself', async () => {
    // Arrange
    const [server, client] = await Promise.all([pageOf('server'), pageOf('client')]);

    // Act
    const reports = await reportsOf(server, client, () => {});

    // Assert
    expect(reports).toHaveLength(1);
  });
});
