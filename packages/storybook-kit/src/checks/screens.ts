import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

import { appOf } from '@gate/visual-diff/policy';

import { claimsOf, filesUnder, idOf, routesOf, titleOf } from '../screens';
import { repoOf, storiedApps, type StorybookUnderTest } from './app';

/**
 * Every route is a screen (designs/STANDARD.md, "Every route is a screen").
 *
 * Each screen story declares the routes it stands for, on its meta:
 * `parameters: { screen: { routes: ['/blog/[slug]'] } }`, each spelled as the
 * directories under `app/` spell it. This suite lists every page the app router
 * serves and fails on a page no story claims — a route added without its screen
 * — and on a claim no page answers, which is a route renamed or deleted under a
 * story that still says it draws it. A page that only redirects draws nothing, so it
 * owes no screen; one may still claim it beside the page it leads to.
 *
 * Read off the files rather than off a Storybook build, so it runs in `test` with nothing built.
 *
 * A screen's app is read off its title, never its path: the console splits the
 * `screens` tier by app and opens each screen on its own app's board, and both read
 * the app off the story id, which Storybook slugs from the title. A story copied from
 * one app into another and left titled for the first would open the wrong app's board,
 * with nothing to say so.
 */
export function checkScreens(storybook: StorybookUnderTest) {
  const repo = repoOf(storybook);
  // Next's own trees. An Expo app keeps its screens beside `app/`, where every file is
  // a route, and answers for them from the Storybook that draws them.
  const next = storiedApps(repo).filter(({ appDir }) => path.basename(appDir) === 'app');
  const apps = next.map(({ app, appDir }) => {
    const stories = filesUnder(appDir, (name) => name.endsWith('.stories.tsx')).map(
      (file) => {
        const source = fs.readFileSync(file, 'utf8');

        return {
          app,
          file: path.relative(repo, file),
          title: titleOf(source),
          claims: claimsOf(source),
        };
      },
    );

    return {
      app,
      ...routesOf(appDir),
      stories,
      claimed: new Set(stories.flatMap(({ claims }) => claims ?? [])),
    };
  });
  const screens = apps.flatMap(({ stories }) => stories);

  describe('screen routes', () => {
    // Without these, every `it.each` below passes on an empty list the day the
    // layout of an app changes.
    it.each(apps)('finds the pages of apps/$app', ({ served }) => {
      // Arrange & Act & Assert
      expect(served.length).toBeGreaterThan(0);
    });

    it.each(apps)('finds the screen stories of apps/$app', ({ stories }) => {
      // Arrange & Act & Assert
      expect(stories.length).toBeGreaterThan(0);
    });

    it.each(screens)('$file declares the routes it draws', ({ claims }) => {
      // Arrange & Act & Assert
      expect(claims).not.toBeNull();
    });

    it.each(apps)(
      'every page of apps/$app that draws has a screen',
      ({ drawn, claimed }) => {
        // Arrange & Act
        const unclaimed = drawn.filter((route) => !claimed.has(route));

        // Assert
        expect(unclaimed).toEqual([]);
      },
    );

    it.each(apps)(
      'every route a screen of apps/$app claims is a page',
      ({ served, claimed }) => {
        // Arrange & Act
        const stale = [...claimed].filter((route) => !served.includes(route));

        // Assert
        expect(stale).toEqual([]);
      },
    );
  });

  describe('screen story titles', () => {
    it.each(screens)('$file is titled under Screens/', ({ title }) => {
      // Arrange & Act & Assert
      expect(title).toMatch(/^Screens\//);
    });

    it.each(screens)(
      '$file is titled under the app its directory is',
      ({ app, title }) => {
        // Arrange & Act
        const titled = appOf(`${idOf(title)}--default`);

        // Assert
        expect(titled).toBe(app);
      },
    );
  });
}
