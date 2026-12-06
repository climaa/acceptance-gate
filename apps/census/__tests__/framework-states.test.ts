import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FrameworkStatesCard } from '@/components/HomeSections';
import { frameworkStatesOf, showsNextStates } from '@/lib/framework-states.ts';
import { errorPrompt } from '@/lib/gap-prompt.ts';
import type { Gap, Measurement, Workspace } from '@/lib/measurement.ts';
import { refreshRoutes } from '@/lib/route-refresh.ts';
import { sample } from './sample.ts';

type Visual = Extract<Workspace['dimensions']['visual'], { state: 'measured' }>;

const tally = (own: number, inherited: number, none: number) => ({
  own,
  inherited,
  none,
});

/** A measured workspace of the sample, its Visual value given `extra`, under `name`. */
function workspace(base: Workspace, name: string, path: string, extra: Partial<Visual>) {
  const visual = base.dimensions.visual as Visual;
  const { routes: _app, ...rest } = visual;
  return {
    ...base,
    name,
    path,
    dimensions: { ...base.dimensions, visual: { ...rest, ...extra } },
  } satisfies Workspace;
}

const routeGap = (ws: string, subject: string): Gap => ({
  id: `route-state-missing:${ws}:${subject}`,
  workspace: ws,
  dimension: 'visual',
  kind: 'route-state-missing',
  subject,
  title: `${ws}: ${subject}`,
});

/** The sample with a Pages Router app, an Expo app and a Vite app beside its own. */
function withFrameworks(): {
  measurement: Measurement;
  map: ReturnType<typeof sample>['map'];
} {
  const { measurement, map } = sample();
  const base = measurement.workspaces.find(
    (ws) => ws.dimensions.visual.state === 'measured' && ws.dimensions.visual.routes,
  )!;
  const web = workspace(base, '@x/web', 'apps/web', {
    pagesRoutes: { total: 2, error: tally(0, 0, 2), notFound: tally(0, 2, 0) },
  });
  const mobile = workspace(base, '@x/mobile', 'apps/mobile', {
    expoRoutes: { total: 4, error: tally(1, 0, 3), notFound: tally(0, 4, 0) },
  });
  const legacy = workspace(base, '@x/legacy', 'apps/legacy', { spa: 'vite' });
  return {
    map,
    measurement: {
      ...measurement,
      workspaces: [...measurement.workspaces, web, mobile, legacy],
      gaps: [
        ...measurement.gaps,
        routeGap('@x/web', '/:error'),
        routeGap('@x/web', '/about:error'),
        routeGap('@x/mobile', '/:error'),
      ],
    },
  };
}

describe('frameworkStatesOf', () => {
  it('draws no card for a repository of App Router apps alone', () => {
    // Arrange
    const { measurement, map } = sample();

    // Act
    const cards = frameworkStatesOf(measurement, map);

    // Assert
    expect(cards).toEqual([]);
  });

  it('draws the Pages Router, Expo Router and SPA cards, in that order', () => {
    // Arrange
    const { measurement, map } = withFrameworks();

    // Act
    const cards = frameworkStatesOf(measurement, map);

    // Assert
    expect(cards.map((c) => [c.framework, c.title, c.mark])).toEqual([
      ['next-pages', 'Screen states · Next.js Pages', 'next'],
      ['expo-router', 'Screen states · Expo Router', 'expo'],
      ['spa', 'Screen states · SPA', 'react'],
    ]);
  });

  it('gives a router two pies, error and not-found, and no loading', () => {
    // Arrange
    const { measurement, map } = withFrameworks();

    // Act
    const [, expo] = frameworkStatesOf(measurement, map);

    // Assert
    expect(expo?.pies).toEqual([
      { name: 'error', own: 1, inherited: 0, none: 3 },
      { name: 'not-found', own: 0, inherited: 4, none: 0 },
    ]);
    expect(expo?.heading).toBe('3 routes without error');
    expect(expo?.caption).toBe(
      'Expo Router files across 4 routes in @x/mobile. Expo Router has no loading file, so only error and not-found are measured.',
    );
  });

  it('lists each app’s routes without error from its gaps, with the router’s prompt', () => {
    // Arrange
    const { measurement, map } = withFrameworks();

    // Act
    const [pages] = frameworkStatesOf(measurement, map);

    // Assert
    expect(pages?.withoutError).toEqual([
      {
        app: '@x/web',
        path: 'apps/web',
        routes: ['/', '/about'],
        prompt: errorPrompt('next-pages', 'apps/web', ['/', '/about']),
      },
    ]);
  });

  it('says a single-page app declares its screens in code, and draws no pie', () => {
    // Arrange
    const { measurement, map } = withFrameworks();

    // Act
    const spa = frameworkStatesOf(measurement, map).at(-1);

    // Assert
    expect(spa?.pies).toEqual([]);
    expect(spa?.caption).toBe(
      '@x/legacy is a Vite single-page app. It declares its screens in code, not in files, so census does not measure their states.',
    );
  });

  it('names several single-page apps together', () => {
    // Arrange
    const { measurement, map } = withFrameworks();
    const legacy = measurement.workspaces.at(-1)!;
    const admin = workspace(legacy, '@x/admin', 'apps/admin', { spa: 'cra' });
    const both = { ...measurement, workspaces: [...measurement.workspaces, admin] };

    // Act
    const spa = frameworkStatesOf(both, map).at(-1);

    // Assert
    expect(spa?.caption).toMatch(/^@x\/legacy and @x\/admin are single-page apps\. They/);
  });
});

describe('showsNextStates', () => {
  const empty = { pies: [{ own: 0, inherited: 0, none: 0 }] };
  const some = { pies: [{ own: 1, inherited: 0, none: 0 }] };

  it.each([
    ['has App Router routes', some, [{}], true],
    ['has nothing at all', empty, [], true],
    ['has only another framework', empty, [{}], false],
  ] as const)(
    'draws the Next.js card when the repository %s: %s',
    (_, states, others, shown) => {
      // Act
      const drawn = showsNextStates(states, others);

      // Assert
      expect(drawn).toBe(shown);
    },
  );
});

describe('FrameworkStatesCard', () => {
  it('draws the card’s title, its framework mark and its routes without error', () => {
    // Arrange
    const { measurement, map } = withFrameworks();
    const [pages] = frameworkStatesOf(measurement, map);

    // Act
    const html = renderToStaticMarkup(
      createElement(FrameworkStatesCard, { data: pages! }),
    );

    // Assert
    expect(html).toContain('Screen states · Next.js Pages');
    expect(html).toContain('ds-framework-mark census-card__mark');
    expect(html).toContain('2 routes without error');
    expect(html).toContain('@x/web: /, /about');
  });

  it('draws a single-page app’s card with no pies and no rows', () => {
    // Arrange
    const { measurement, map } = withFrameworks();
    const spa = frameworkStatesOf(measurement, map).at(-1)!;

    // Act
    const html = renderToStaticMarkup(createElement(FrameworkStatesCard, { data: spa }));

    // Assert
    expect(html).not.toContain('ds-state-pies');
    expect(html).not.toContain('census-routes');
  });
});

describe('errorPrompt', () => {
  it('asks a Pages Router app for its one error page, and an Expo app for boundaries', () => {
    // Act
    const pages = errorPrompt('next-pages', 'apps/web', ['/', '/about']);
    const expo = errorPrompt('expo-router', 'apps/mobile', ['/me']);

    // Assert
    expect(pages).toContain('add pages/_error.tsx to apps/web');
    expect(pages).toContain('/ and /about');
    expect(expo).toContain('give /me in apps/mobile an error boundary');
  });
});

describe('refreshRoutes', () => {
  it('keeps the measured states of a workspace another router was read with', () => {
    // Arrange
    const { measurement, map } = withFrameworks();

    // Act
    const refreshed = refreshRoutes(measurement, { 'apps/web': ['page.tsx'] }, map);

    // Assert
    expect(refreshed.workspaces).toEqual(measurement.workspaces);
    expect(refreshed.gaps).toEqual(measurement.gaps);
  });
});
