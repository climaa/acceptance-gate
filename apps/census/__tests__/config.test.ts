import { describe, expect, it } from 'vitest';

import { PSEUDO_WORKSPACES } from '@/lib/assemble.ts';
import {
  configFromDiscovery,
  DEFAULT_CONFIG,
  readConfig,
  readDiscovery,
  type Checkout,
} from '@/lib/config.ts';
import type { Discovery } from '@/lib/discover.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import {
  APP_WORKSPACES,
  FEATURE_APPS,
  FEATURE_MAP,
  LOCAL_FEATURES,
} from '@/lib/features.ts';
import type { DimensionValue, Workspace } from '@/lib/measurement.ts';

/**
 * `census.config.json`: what a checkout measured with `--root` says about itself.
 * A file that is wrong stops the measure step before a suite runs, so every
 * problem has to come back at once, each naming where it is.
 */
const VALID = {
  repo: 'climaa/landing-lab',
  storybook: 'apps/storybook',
  sharedVitestConfig: 'vitest.sandcastle.config.mts',
  pseudoWorkspaces: [{ name: 'scripts/', path: 'scripts' }],
  apps: { web: 'apps/web', console: 'apps/visual-diff-ui' },
  features: { smoke: 'web', 'visual-diff-flow': 'console' },
  localFeatures: ['visual-diff-flow'],
};

/** A checkout that holds exactly what `VALID` names. */
function checkout(
  over: Partial<{ missing: string[]; featureNames: string[] }> = {},
): Checkout {
  const present = new Set([
    'apps/storybook/package.json',
    'apps/web/package.json',
    'apps/visual-diff-ui/package.json',
    'scripts',
    'vitest.sandcastle.config.mts',
  ]);
  for (const path of over.missing ?? []) present.delete(path);
  return {
    has: (path) => present.has(path),
    featureNames: over.featureNames ?? ['smoke', 'visual-diff-flow'],
    routes: (path) => (path === 'apps/web' ? ['/', '/blog', '/blog/[slug]'] : []),
  };
}

const problemsOf = (value: unknown, where = checkout()) => {
  const read = readConfig(value, where);
  return 'problems' in read ? read.problems : [];
};

describe('readConfig', () => {
  it('returns the config when the file and the checkout agree', () => {
    const read = readConfig(VALID, checkout());

    expect(read).toEqual({ config: VALID });
  });

  it('accepts a checkout with no shared vitest config', () => {
    const read = readConfig({ ...VALID, sharedVitestConfig: null }, checkout());

    expect('config' in read).toBe(true);
  });

  it('refuses a value that is not an object, naming the file', () => {
    const problems = problemsOf('nope');

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^census\.config\.json: /);
  });

  it('refuses an unknown key', () => {
    const problems = problemsOf({ ...VALID, scope: '@lab' });

    expect(problems.join('\n')).toContain('scope');
  });

  it('names every missing key at once', () => {
    const problems = problemsOf({ repo: 'climaa/landing-lab' });

    expect(problems.map((p) => p.split(':')[0])).toEqual([
      'storybook',
      'sharedVitestConfig',
      'pseudoWorkspaces',
      'apps',
      'features',
      'localFeatures',
    ]);
  });

  it('refuses a repo that is not owner/name', () => {
    const problems = problemsOf({ ...VALID, repo: 'landing-lab' });

    expect(problems).toEqual(['repo: expected owner/name']);
  });

  it('accepts a checkout with no Storybook, and checks no workspace for it', () => {
    const read = readConfig(
      { ...VALID, storybook: null },
      checkout({ missing: ['apps/storybook/package.json'] }),
    );

    expect(read).toEqual({ config: { ...VALID, storybook: null } });
  });

  it('refuses an app, and a Storybook, that name no workspace', () => {
    const problems = problemsOf(
      VALID,
      checkout({ missing: ['apps/web/package.json', 'apps/storybook/package.json'] }),
    );

    expect(problems).toEqual([
      'storybook: apps/storybook is not a workspace',
      'apps.web: apps/web is not a workspace',
    ]);
  });

  it('refuses a pseudo-workspace and a shared config that do not exist', () => {
    const problems = problemsOf(
      VALID,
      checkout({ missing: ['scripts', 'vitest.sandcastle.config.mts'] }),
    );

    expect(problems).toEqual([
      'pseudoWorkspaces.0.path: scripts does not exist',
      'sharedVitestConfig: vitest.sandcastle.config.mts does not exist',
    ]);
  });

  it('refuses a feature that names no app', () => {
    const problems = problemsOf({
      ...VALID,
      features: { ...VALID.features, smoke: 'blog' },
    });

    expect(problems).toEqual(['features.smoke: blog is not in apps']);
  });

  it('refuses a .feature file the config does not map', () => {
    const problems = problemsOf(
      VALID,
      checkout({ featureNames: ['smoke', 'visual-diff-flow', 'pricing'] }),
    );

    expect(problems).toEqual(['features: pricing.feature is not mapped to an app']);
  });

  it('refuses a mapped feature whose file is gone', () => {
    const problems = problemsOf(VALID, checkout({ featureNames: ['smoke'] }));

    expect(problems).toEqual([
      'features.visual-diff-flow: no visual-diff-flow.feature under apps/e2e/features',
    ]);
  });

  it('refuses a local feature that is not in the map', () => {
    const problems = problemsOf({ ...VALID, localFeatures: ['ghost'] });

    expect(problems).toEqual(['localFeatures.0: ghost is not in features']);
  });

  it('accepts routes declared without a loading state', () => {
    const value = { ...VALID, noLoading: { 'apps/web': ['/blog', '/blog/[slug]'] } };

    const read = readConfig(value, checkout());

    expect(read).toEqual({ config: value });
  });

  it('refuses noLoading that is not a list of routes per app', () => {
    const problems = problemsOf({ ...VALID, noLoading: { 'apps/web': '/blog' } });

    expect(problems.map((p) => p.split(':')[0])).toEqual(['noLoading.apps/web']);
  });

  it('refuses a noLoading app that is not deployed, and a route its app does not have', () => {
    const problems = problemsOf({
      ...VALID,
      noLoading: { 'apps/web': ['/blog', '/pricing'], 'apps/docs': ['/'] },
    });

    expect(problems).toEqual([
      'noLoading.apps/web.1: /pricing is not a route of apps/web',
      'noLoading.apps/docs: apps/docs is not in apps',
    ]);
  });
});

describe('DEFAULT_CONFIG', () => {
  it('is this repository, from the constants the app reads', () => {
    expect(DEFAULT_CONFIG).toEqual({
      repo: 'climaa/acceptance-gate',
      storybook: 'apps/storybook',
      sharedVitestConfig: 'vitest.sandcastle.config.mts',
      pseudoWorkspaces: [...PSEUDO_WORKSPACES],
      apps: APP_WORKSPACES,
      features: FEATURE_APPS,
      localFeatures: [...LOCAL_FEATURES],
      noLoading: {
        'apps/blog': ['/blog', '/blog/[slug]', '/blog/page/[n]', '/changelog'],
        'apps/census': [
          '/',
          '/[workspace]',
          '/category/[category]',
          '/dimension/[dimension]',
          '/dimension/[dimension]/category/[category]',
        ],
      },
    });
  });

  // Regression: #1012 declared the blog's exempt routes in config.ts and #1018
  // the census's in features.ts, each list missing the other's. census:measure
  // wrote its gaps under DEFAULT_CONFIG and the app derived them again under
  // FEATURE_MAP, so a measurement of main (#1015) wrote 30 gaps and failed the
  // gate on reading back 25.
  it('declares the same routes without a loading state as the map the app reads', () => {
    expect(DEFAULT_CONFIG.noLoading).toEqual(FEATURE_MAP.noLoading);
  });

  it('gives the gaps the app derives again from the measurement', () => {
    // Arrange: a blog route and a census route, each exempt, beside one that is not.
    const blog = workspaceAt('@gate/blog', 'apps/blog');
    const census = workspaceAt('@gate/census', 'apps/census');
    const subjects = {
      'apps/blog': subjectsOf(['/changelog', '/about']),
      'apps/census': subjectsOf(['/[workspace]']),
    };

    // Act
    const measured = deriveGaps([blog, census], subjects, DEFAULT_CONFIG);
    const read = deriveGaps([blog, census], subjects, FEATURE_MAP);

    // Assert
    expect(read).toEqual(measured);
    expect(measured.map((g) => g.id)).toEqual([
      'route-state-missing:apps/blog:/about:loading',
    ]);
  });
});

const notApplicable = (dimension: DimensionValue['dimension']): DimensionValue =>
  ({ dimension, state: 'not-applicable', reason: 'n/a' }) as DimensionValue;

function workspaceAt(name: string, path: string): Workspace {
  return {
    name,
    path,
    category: 'apps',
    dimensions: {
      code: notApplicable('code'),
      visual: notApplicable('visual'),
      acceptance: notApplicable('acceptance'),
      health: notApplicable('health'),
    },
  } as Workspace;
}

/** Routes with no loading state of their own, inheriting error and not-found. */
function subjectsOf(routes: readonly string[]) {
  return {
    incomplete: [],
    unstoried: [],
    routes: routes.map((route) => ({
      route,
      loading: 'none' as const,
      error: 'inherited' as const,
      notFound: 'inherited' as const,
    })),
  };
}

/** What census:discover wrote about a repository census does not own: a Next app at its root. */
const DISCOVERY: Discovery = {
  schema: 1,
  repo: 'someone/landing',
  commit: 'a'.repeat(40),
  language: 'ts',
  node: null,
  packageManager: { name: 'npm', from: 'lockfile' },
  monorepo: { tool: 'none', workspaces: 'none' },
  workspaces: [
    { name: 'landing', path: '.', category: 'apps', framework: 'next', router: 'app' },
  ],
  tests: [{ workspace: '.', runner: 'none', config: null, coverage: false }],
  storybook: null,
  acceptance: { kind: 'playwright', specs: 3, paths: ['e2e'] },
  scaffolding: [],
  missing: [{ field: 'node', why: 'No .nvmrc, .node-version or engines.node' }],
};

describe('readDiscovery', () => {
  it('returns a discovery that passes its schema and names its repository', () => {
    const read = readDiscovery(DISCOVERY);

    expect(read).toEqual({ discovery: DISCOVERY });
  });

  it('refuses a value its schema refuses, naming every path', () => {
    const read = readDiscovery({ ...DISCOVERY, commit: 'HEAD', workspaces: [] });

    expect(read).toEqual({
      problems: [
        'commit: expected a 40-hex commit',
        'workspaces: Too small: expected array to have >=1 items',
      ],
    });
  });

  it('refuses a discovery with no GitHub repository: a measurement names one', () => {
    const read = readDiscovery({ ...DISCOVERY, repo: null });

    expect(read).toEqual({
      problems: [
        'repo: the discovery names no owner/name, and a measurement has to (origin is not on GitHub)',
      ],
    });
  });
});

describe('configFromDiscovery', () => {
  it('is a config with no Storybook, no shared config, no pseudo-workspace and no feature', () => {
    const config = configFromDiscovery({ ...DISCOVERY, repo: 'someone/landing' });

    expect(config).toEqual({
      repo: 'someone/landing',
      storybook: null,
      sharedVitestConfig: null,
      pseudoWorkspaces: [],
      apps: { landing: '.' },
      features: {},
      localFeatures: [],
    });
  });

  it('deploys every workspace with a framework, and none without', () => {
    const config = configFromDiscovery({
      ...DISCOVERY,
      repo: 'someone/shop',
      workspaces: [
        {
          name: 'web',
          path: 'apps/web',
          category: 'apps',
          framework: 'vite',
          router: 'none',
        },
        {
          name: 'api',
          path: 'apps/api',
          category: 'apps',
          framework: 'express',
          router: 'none',
        },
        {
          name: 'ui',
          path: 'packages/ui',
          category: 'packages',
          framework: 'none',
          router: 'none',
        },
      ],
    });

    expect(config.apps).toEqual({ web: 'apps/web', api: 'apps/api' });
  });

  it('keeps the Storybook workspace the discovery found', () => {
    const config = configFromDiscovery({
      ...DISCOVERY,
      repo: 'someone/landing',
      storybook: { workspace: '.', version: '10.0.0' },
    });

    expect(config.storybook).toBe('.');
  });
});
