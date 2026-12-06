import { describe, expect, it } from 'vitest';

import {
  errorSummary,
  expoRouteStates,
  exportsErrorBoundary,
  pagesRouteStates,
} from '@/lib/collect/routes.ts';
import { screenStates } from '@/lib/collect/screen-states.ts';

/** A Pages Router app's files as `git ls-files` lists them, relative to `pages/`. */
const PAGES = [
  '_app.tsx',
  '_document.tsx',
  '404.tsx',
  'index.tsx',
  'about.tsx',
  'blog/index.tsx',
  'blog/[slug].tsx',
  'api/health.ts',
  'api/posts/[id].ts',
];

/** An Expo Router app's files, relative to `app/`. */
const EXPO = [
  '_layout.tsx',
  '+not-found.tsx',
  '+html.tsx',
  'index.tsx',
  'availability.tsx',
  '(tabs)/_layout.tsx',
  '(tabs)/me.tsx',
  '(tabs)/week.tsx',
  'api/ping+api.ts',
  'styles.css',
];

describe('pagesRouteStates', () => {
  it('lists every page file as a route, leaving out the special files and api/', () => {
    // Arrange
    const files = PAGES;

    // Act
    const routes = pagesRouteStates(files).map((r) => r.route);

    // Assert
    expect(routes).toEqual(['/', '/about', '/blog', '/blog/[slug]']);
  });

  it('inherits not-found from pages/404 and has no error page without _error or 500', () => {
    // Arrange
    const files = PAGES;

    // Act
    const blog = pagesRouteStates(files).find((r) => r.route === '/blog/[slug]');

    // Assert
    expect(blog).toEqual({ route: '/blog/[slug]', error: 'none', notFound: 'inherited' });
  });

  it('inherits the error page from either _error or 500', () => {
    // Arrange
    const withError = ['_error.tsx', 'index.tsx'];
    const with500 = ['500.js', 'index.js'];

    // Act
    const [fromError] = pagesRouteStates(withError);
    const [from500] = pagesRouteStates(with500);

    // Assert
    expect(fromError?.error).toBe('inherited');
    expect(from500?.error).toBe('inherited');
  });

  it('carries no loading state', () => {
    // Arrange
    const files = PAGES;

    // Act
    const routes = pagesRouteStates(files);

    // Assert
    expect(routes.every((r) => r.loading === undefined)).toBe(true);
  });
});

describe('expoRouteStates', () => {
  it('lists every screen, dropping groups, layouts, special files and API routes', () => {
    // Arrange
    const files = EXPO;

    // Act
    const routes = expoRouteStates(files, new Set()).map((r) => r.route);

    // Assert
    expect(routes).toEqual(['/', '/availability', '/me', '/week']);
  });

  it('calls error own when the screen exports ErrorBoundary', () => {
    // Arrange
    const boundaries = new Set(['(tabs)/week.tsx']);

    // Act
    const week = expoRouteStates(EXPO, boundaries).find((r) => r.route === '/week');

    // Assert
    expect(week?.error).toBe('own');
  });

  it('calls error inherited from a layout above the screen, and none without one', () => {
    // Arrange
    const boundaries = new Set(['(tabs)/_layout.tsx']);

    // Act
    const routes = expoRouteStates(EXPO, boundaries);

    // Assert
    expect(routes.find((r) => r.route === '/me')?.error).toBe('inherited');
    expect(routes.find((r) => r.route === '/')?.error).toBe('none');
  });

  it('takes not-found from the nearest +not-found and has no loading state', () => {
    // Arrange
    const files = EXPO;

    // Act
    const me = expoRouteStates(files, new Set()).find((r) => r.route === '/me');

    // Assert
    expect(me).toEqual({ route: '/me', error: 'none', notFound: 'inherited' });
  });
});

describe('exportsErrorBoundary', () => {
  it('finds a declared or re-exported ErrorBoundary', () => {
    // Arrange
    const declared = 'export function ErrorBoundary({ error }) { return null; }';
    const constant = 'export const ErrorBoundary = () => null;';
    const reexported = "export { ErrorBoundary } from 'expo-router';";

    // Act
    const found = [declared, constant, reexported].map(exportsErrorBoundary);

    // Assert
    expect(found).toEqual([true, true, true]);
  });

  it('ignores a module that only mentions it', () => {
    // Arrange
    const source = "import { ErrorBoundary } from 'expo-router';\nexport default Screen;";

    // Act
    const found = exportsErrorBoundary(source);

    // Assert
    expect(found).toBe(false);
  });
});

describe('errorSummary', () => {
  it('counts error and not-found by source, with no loading tally', () => {
    // Arrange
    const routes = expoRouteStates(EXPO, new Set(['(tabs)/week.tsx']));

    // Act
    const summary = errorSummary(routes);

    // Assert
    expect(summary).toEqual({
      total: 4,
      error: { own: 1, inherited: 0, none: 3 },
      notFound: { own: 0, inherited: 4, none: 0 },
    });
  });
});

describe('screenStates', () => {
  const files = (app: string[], pages: string[] = [], boundaries: string[] = []) => ({
    app,
    pages,
    errorBoundaries: new Set(boundaries),
  });

  it('reads both Next routers, each into its own counts', () => {
    // Arrange
    const next = files(['page.tsx', 'loading.tsx'], ['index.tsx', '404.tsx']);

    // Act
    const states = screenStates('next', next);

    // Assert
    expect(states.routes).toHaveLength(2);
    expect(states.value.routes?.total).toBe(1);
    expect(states.value.pagesRoutes).toEqual({
      total: 1,
      error: { own: 0, inherited: 0, none: 1 },
      notFound: { own: 0, inherited: 1, none: 0 },
    });
  });

  it('reads an Expo app with the Expo collector, never the App Router one', () => {
    // Arrange
    const expo = files(['_layout.tsx', 'index.tsx'], [], ['index.tsx']);

    // Act
    const states = screenStates('expo', expo);

    // Assert
    expect(states.value).toEqual({
      expoRoutes: {
        total: 1,
        error: { own: 1, inherited: 0, none: 0 },
        notFound: { own: 0, inherited: 0, none: 1 },
      },
    });
  });

  it('marks a single-page app and reads no route', () => {
    // Arrange
    const spa = files(['page.tsx']);

    // Act
    const vite = screenStates('vite', spa);
    const cra = screenStates('cra', spa);

    // Assert
    expect(vite).toEqual({ routes: [], value: { spa: 'vite' } });
    expect(cra).toEqual({ routes: [], value: { spa: 'cra' } });
  });

  it('reads nothing for a workspace that serves no screens', () => {
    // Arrange
    const none = files(['page.tsx']);

    // Act
    const states = screenStates('none', none);

    // Assert
    expect(states).toEqual({ routes: [], value: {} });
  });
});
