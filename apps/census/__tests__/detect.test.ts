import { describe, expect, it } from 'vitest';

import { configProblems, type CensusConfig, type Checkout } from '@/lib/config.ts';
import { detectConfig, detectedApps, featureApp, isLocalFeature } from '@/lib/detect.ts';
import { discover, type Discovery, type DiscoveryInput } from '@/lib/discover.ts';

/**
 * A checkout's census config worked out from its discovery (`lib/detect.ts`),
 * so `census:measure --root` measures a repository that carries no
 * `census.config.json`, or only part of one. Every tree is a synthetic
 * `git ls-files` list with the text of the files the rules read, as in
 * discover.test.ts.
 */
type Tree = Record<string, string | object>;

function tree(files: Tree): DiscoveryInput {
  return {
    files: Object.keys(files),
    read: (file) => {
      const value = files[file];
      if (value === undefined) return null;
      return typeof value === 'string' ? value : JSON.stringify(value);
    },
  };
}

function discovered(files: Tree, repo: string | null = 'someone/shop'): Discovery {
  const found = discover(tree(files), { repo, commit: 'a'.repeat(40) });
  if ('outOfScope' in found) throw new Error(`out of scope: ${found.outOfScope}`);
  return found;
}

const features = (files: Tree) =>
  Object.keys(files).filter((f) => f.endsWith('.feature'));

/** The checkout the tree is, as `census:measure` describes one to the config rules. */
function checkoutOf(files: Tree): Checkout {
  const paths = Object.keys(files);
  return {
    has: (path) => paths.some((f) => f === path || f.startsWith(`${path}/`)),
    featureNames: features(files).map((f) => String(f.split('/').at(-1)).slice(0, -8)),
    routes: () => [],
    tracks: (path) => paths.some((f) => f === path || f.startsWith(`${path}/`)),
  };
}

function detected(files: Tree, overrides: Partial<CensusConfig> = {}) {
  const result = detectConfig(discovered(files), features(files), overrides);
  if ('problems' in result) throw new Error(result.problems.join('\n'));
  return result;
}

const MONOREPO = {
  'package.json': { name: 'shop', private: true },
  'pnpm-workspace.yaml': 'packages:\n  - "apps/*"\n  - "packages/*"\n',
  'apps/web/package.json': { name: '@shop/web', dependencies: { next: '^16' } },
  'apps/web/app/page.tsx': '',
  'apps/admin/package.json': { name: '@shop/admin', dependencies: { vite: '^7' } },
  'apps/admin/src/main.tsx': '',
  'apps/docs/package.json': {
    name: '@shop/docs',
    devDependencies: { storybook: '^10' },
  },
  'apps/docs/.storybook/main.ts': '',
  'packages/ui/package.json': { name: '@shop/ui' },
  'packages/ui/src/Button.tsx': '',
};

describe('detectedApps', () => {
  it('lists every workspace with a framework and the Storybook one, keyed by its folder', () => {
    // Arrange & Act
    const apps = detectedApps(discovered(MONOREPO));

    // Assert
    expect(apps).toEqual({ admin: 'apps/admin', docs: 'apps/docs', web: 'apps/web' });
  });

  it('keys two workspaces that share a folder name by their package names', () => {
    // Arrange
    const files = {
      'package.json': { name: 'shop' },
      'pnpm-workspace.yaml': 'packages:\n  - "apps/*"\n  - "sites/*"\n',
      'apps/web/package.json': { name: '@shop/web', dependencies: { next: '^16' } },
      'apps/web/a.ts': '',
      'sites/web/package.json': { name: '@shop/site', dependencies: { vite: '^7' } },
    };

    // Act
    const apps = detectedApps(discovered(files));

    // Assert
    expect(apps).toEqual({ '@shop/site': 'sites/web', '@shop/web': 'apps/web' });
  });

  it('keys a single-package app by its package name, without the scope', () => {
    // Arrange
    const files = {
      'package.json': { name: '@me/landing', dependencies: { next: '^16' } },
      'app/page.tsx': '',
    };

    // Act
    const apps = detectedApps(discovered(files));

    // Assert
    expect(apps).toEqual({ landing: '.' });
  });
});

describe('featureApp', () => {
  const apps = { web: 'apps/web', admin: 'apps/admin', 'admin-tools': 'apps/tools' };

  it('gives a feature to the app whose workspace holds it', () => {
    // Act & Assert
    expect(featureApp('apps/admin/e2e/checkout.feature', apps)).toBe('admin');
  });

  it('else to the app a folder of its path is named after, the nearest first', () => {
    // Act & Assert
    expect(featureApp('e2e/features/web/admin/orders.feature', apps)).toBe('admin');
  });

  it('else to the app its name is or starts with, the longest key winning', () => {
    // Act & Assert
    expect(featureApp('e2e/features/web.feature', apps)).toBe('web');
    expect(featureApp('e2e/features/admin-tools-export.feature', apps)).toBe(
      'admin-tools',
    );
  });

  it('never reads a name that merely begins with a key as that app', () => {
    // Act & Assert
    expect(featureApp('e2e/features/webhooks.feature', apps)).toBeUndefined();
  });

  it('else to the one app there is', () => {
    // Act & Assert
    expect(featureApp('e2e/features/smoke.feature', { web: 'apps/web' })).toBe('web');
  });

  it('else to none', () => {
    // Act & Assert
    expect(featureApp('e2e/features/smoke.feature', apps)).toBeUndefined();
  });
});

describe('isLocalFeature', () => {
  it('is a feature under a local/ folder, and no other', () => {
    // Act & Assert
    expect(isLocalFeature('apps/e2e/features/local/flow.feature')).toBe(true);
    expect(isLocalFeature('apps/e2e/features/local.feature')).toBe(false);
  });
});

describe('detectConfig', () => {
  it('lays each field the file states over the discovered one, whole', () => {
    // Arrange & Act
    const { config } = detected(MONOREPO, {
      apps: { shop: 'apps/web' },
      noStory: { 'apps/web': ['Analytics'] },
    });

    // Assert
    expect(config.apps).toEqual({ shop: 'apps/web' });
    expect(config.noStory).toEqual({ 'apps/web': ['Analytics'] });
    expect(config.storybook).toBe('apps/docs');
  });

  it('attributes the features to the apps the file states, not the discovered ones', () => {
    // Arrange
    const files = { ...MONOREPO, 'e2e/features/shop-cart.feature': '' };

    // Act
    const { config, unattributed } = detected(files, { apps: { shop: 'apps/web' } });

    // Assert
    expect(config.features).toEqual({ 'shop-cart': 'shop' });
    expect(unattributed).toEqual([]);
  });

  it('names nothing unattributed when the file states the features', () => {
    // Arrange
    const files = { ...MONOREPO, 'e2e/features/smoke.feature': '' };

    // Act
    const { config, unattributed } = detected(files, { features: {} });

    // Assert
    expect(config.features).toEqual({});
    expect(unattributed).toEqual([]);
  });

  it('asks for a repo when origin is not on GitHub and the file names none', () => {
    // Arrange & Act
    const result = detectConfig(discovered(MONOREPO, null), [], {});

    // Assert
    expect(result).toEqual({
      problems: [
        'repo: origin is not on GitHub, so nothing names the repository; state "repo": "owner/name" in census.config.json',
      ],
    });
  });

  it('takes the repo the file states when origin names none', () => {
    // Arrange & Act
    const result = detectConfig(discovered(MONOREPO, null), [], { repo: 'me/shop' });

    // Assert
    expect('config' in result && result.config.repo).toBe('me/shop');
  });
});

describe('a repository with no census.config.json (acceptance)', () => {
  // Scenario: census measures a project nobody configured for it.
  //   Given a pnpm monorepo with a Next shop, a Vite admin, a Storybook and a
  //         Gherkin suite, and no census.config.json
  //   When census works out its config from the tracked files alone
  //   Then every app is found, every feature it can attribute visits its app,
  //        the one it cannot is named, and the config passes the same checks a
  //        hand-written one does.
  const FILES = {
    ...MONOREPO,
    'e2e/package.json': {
      name: '@shop/e2e',
      devDependencies: { '@playwright/test': '^1' },
    },
    'e2e/features/acceptance/web/checkout.feature': '',
    'e2e/features/acceptance/admin-orders.feature': '',
    'e2e/features/acceptance/docs.feature': '',
    'e2e/features/acceptance/smoke.feature': '',
    'e2e/features/local/admin-import.feature': '',
  };

  it('finds the apps, attributes the features and passes the config checks', () => {
    // Arrange
    const discovery = discovered(FILES);

    // Act
    const result = detectConfig(discovery, features(FILES));

    // Assert
    if ('problems' in result) throw new Error(result.problems.join('\n'));
    expect(result).toEqual({
      config: {
        repo: 'someone/shop',
        storybook: 'apps/docs',
        sharedVitestConfig: null,
        pseudoWorkspaces: [],
        apps: { admin: 'apps/admin', docs: 'apps/docs', web: 'apps/web' },
        features: {
          'admin-import': 'admin',
          'admin-orders': 'admin',
          checkout: 'web',
          docs: 'docs',
        },
        localFeatures: ['admin-import'],
      },
      unattributed: ['smoke'],
    });
    expect(
      configProblems(result.config, checkoutOf(FILES), { everyFeature: false }),
    ).toEqual([]);
  });

  it('would still hold a hand-written file to every feature', () => {
    // Arrange
    const result = detectConfig(discovered(FILES), features(FILES));
    if ('problems' in result) throw new Error(result.problems.join('\n'));

    // Act
    const problems = configProblems(result.config, checkoutOf(FILES));

    // Assert
    expect(problems).toEqual(['features: smoke.feature is not mapped to an app']);
  });
});
