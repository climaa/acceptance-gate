import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { withFrameworks } from '@/app/_screens/frameworks.ts';
import { WorkspaceScreen } from '@/components/WorkspaceScreen';
import { workspaceView } from '@/lib/workspace.ts';
import { workspaceStatesOf } from '@/lib/workspace-states.ts';
import { sample } from './sample.ts';

/** The caps headings of the cards drawn, in order. */
const cards = (html: string) =>
  [...html.matchAll(/census-card__title"[^>]*>([^<]+)</g)].map(([, title]) => title);

describe('workspaceStatesOf', () => {
  it("counts an App Router app's own routes alone", () => {
    // Arrange
    const { measurement, map } = sample();

    // Act
    const { next, frameworks } = workspaceStatesOf(measurement, '@gate/blog', map);

    // Assert
    expect(next?.caption).toBe(
      "Next.js route files across 7 routes in blog. error and not-found are inherited from the app's root.",
    );
    expect(next?.pies[0]).toEqual({ name: 'loading', own: 1, inherited: 1, none: 5 });
    expect(next?.withoutLoading.map((row) => row.app)).toEqual(['blog']);
    expect(frameworks).toEqual([]);
  });

  it('gives a package no card', () => {
    // Arrange
    const { measurement, map } = sample();

    // Act
    const states = workspaceStatesOf(measurement, '@gate/ui', map);

    // Assert
    expect(states).toEqual({ next: null, frameworks: [] });
  });

  it.each([
    ['web', 'next-pages'],
    ['mobile', 'expo-router'],
    ['legacy', 'spa'],
  ] as const)('gives %s its own framework’s card and no other', (name, framework) => {
    // Arrange
    const { measurement, map } = withFrameworks(sample());

    // Act
    const { next, frameworks } = workspaceStatesOf(measurement, name, map);

    // Assert
    expect(next).toBeNull();
    expect(frameworks.map((card) => card.framework)).toEqual([framework]);
  });
});

describe('an app’s page', () => {
  it('draws its Screen states card after its gaps and before its screens', () => {
    // Arrange
    const { measurement, map } = sample();
    const view = workspaceView(measurement, 'blog', map)!;

    // Act
    const html = renderToStaticMarkup(createElement(WorkspaceScreen, { view }));

    // Assert
    expect(cards(html)).toContain('Screen states · Next.js');
    const gaps = html.indexOf('id="census-gaps-title"');
    const states = html.indexOf('Screen states · Next.js');
    expect(gaps).toBeGreaterThan(-1);
    expect(states).toBeGreaterThan(gaps);
    expect(html.indexOf('Screens', states)).toBeGreaterThan(states);
  });

  it('draws none on a package’s page', () => {
    // Arrange
    const { measurement, map } = sample();
    const view = workspaceView(measurement, 'ui', map)!;

    // Act
    const html = renderToStaticMarkup(createElement(WorkspaceScreen, { view }));

    // Assert
    expect(html).not.toContain('Screen states');
  });
});
