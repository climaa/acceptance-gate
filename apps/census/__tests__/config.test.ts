import { describe, expect, it } from 'vitest';

import { PSEUDO_WORKSPACES } from '@/lib/assemble.ts';
import {
  configFromDiscovery,
  configProblems,
  DEFAULT_CONFIG,
  parseOverrides,
  readConfig,
  readDiscovery,
  statesEveryField,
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
    tracks: () => true,
  };
}

const problemsOf = (value: unknown, where = checkout()) => {
  const read = readConfig(value, where);
  return 'problems' in read ? read.problems : [];
};

describe('readConfig', () => {
  it('returns the config when the file and the checkout agree', () => {
    // Arrange & Act
    const read = readConfig(VALID, checkout());

    // Assert
    expect(read).toEqual({ config: VALID });
  });

  it('accepts a checkout with no shared vitest config', () => {
    // Arrange & Act
    const read = readConfig({ ...VALID, sharedVitestConfig: null }, checkout());

    // Assert
    expect('config' in read).toBe(true);
  });

  it('refuses a value that is not an object, naming the file', () => {
    // Arrange & Act
    const problems = problemsOf('nope');

    // Assert
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^census\.config\.json: /);
  });

  it('refuses an unknown key', () => {
    // Arrange & Act
    const problems = problemsOf({ ...VALID, scope: '@lab' });

    // Assert
    expect(problems.join('\n')).toContain('scope');
  });

  it('names every missing key at once', () => {
    // Arrange & Act
    const problems = problemsOf({ repo: 'climaa/landing-lab' });

    // Assert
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
    // Arrange & Act
    const problems = problemsOf({ ...VALID, repo: 'landing-lab' });

    // Assert
    expect(problems).toEqual(['repo: expected owner/name']);
  });

  it('accepts a checkout with no Storybook, and checks no workspace for it', () => {
    // Arrange & Act
    const read = readConfig(
      { ...VALID, storybook: null },
      checkout({ missing: ['apps/storybook/package.json'] }),
    );

    // Assert
    expect(read).toEqual({ config: { ...VALID, storybook: null } });
  });

  it('refuses an app, and a Storybook, that name no workspace', () => {
    // Arrange & Act
    const problems = problemsOf(
      VALID,
      checkout({ missing: ['apps/web/package.json', 'apps/storybook/package.json'] }),
    );

    // Assert
    expect(problems).toEqual([
      'storybook: apps/storybook is not a workspace',
      'apps.web: apps/web is not a workspace',
    ]);
  });

  it('refuses a pseudo-workspace and a shared config that do not exist', () => {
    // Arrange & Act
    const problems = problemsOf(
      VALID,
      checkout({ missing: ['scripts', 'vitest.sandcastle.config.mts'] }),
    );

    // Assert
    expect(problems).toEqual([
      'pseudoWorkspaces.0.path: scripts does not exist',
      'sharedVitestConfig: vitest.sandcastle.config.mts does not exist',
    ]);
  });

  it('refuses a feature that names no app', () => {
    // Arrange & Act
    const problems = problemsOf({
      ...VALID,
      features: { ...VALID.features, smoke: 'blog' },
    });

    // Assert
    expect(problems).toEqual(['features.smoke: blog is not in apps']);
  });

  it('refuses a .feature file the config does not map', () => {
    // Arrange & Act
    const problems = problemsOf(
      VALID,
      checkout({ featureNames: ['smoke', 'visual-diff-flow', 'pricing'] }),
    );

    // Assert
    expect(problems).toEqual(['features: pricing.feature is not mapped to an app']);
  });

  it('refuses a mapped feature whose file is gone', () => {
    // Arrange & Act
    const problems = problemsOf(VALID, checkout({ featureNames: ['smoke'] }));

    // Assert
    expect(problems).toEqual([
      'features.visual-diff-flow: no visual-diff-flow.feature under apps/e2e/features',
    ]);
  });

  it('refuses a local feature that is not in the map', () => {
    // Arrange & Act
    const problems = problemsOf({ ...VALID, localFeatures: ['ghost'] });

    // Assert
    expect(problems).toEqual(['localFeatures.0: ghost is not in features']);
  });

  it('accepts routes declared without a loading state', () => {
    // Arrange
    const value = { ...VALID, noLoading: { 'apps/web': ['/blog', '/blog/[slug]'] } };

    // Act
    const read = readConfig(value, checkout());

    // Assert
    expect(read).toEqual({ config: value });
  });

  it('refuses noLoading that is not a list of routes per app', () => {
    // Arrange & Act
    const problems = problemsOf({ ...VALID, noLoading: { 'apps/web': '/blog' } });

    // Assert
    expect(problems.map((p) => p.split(':')[0])).toEqual(['noLoading.apps/web']);
  });

  it('refuses a noLoading app that is not deployed, and a route its app does not have', () => {
    // Arrange & Act
    const problems = problemsOf({
      ...VALID,
      noLoading: { 'apps/web': ['/blog', '/pricing'], 'apps/docs': ['/'] },
    });

    // Assert
    expect(problems).toEqual([
      'noLoading.apps/web.1: /pricing is not a route of apps/web',
      'noLoading.apps/docs: apps/docs is not in apps',
    ]);
  });
  it('accepts a route without metadata of its own, with the reason', () => {
    // Arrange
    const value = { ...VALID, noMetadata: { 'apps/web': { '/blog': 'Behind a login' } } };

    // Act
    const read = readConfig(value, checkout());

    // Assert
    expect(read).toEqual({ config: value });
  });

  it('refuses a noScenario app that is not deployed, a route it lacks, and no reason', () => {
    // Act
    const problems = [
      problemsOf({
        ...VALID,
        noScenario: { 'apps/web': { '/pricing': 'Why' }, 'apps/docs': { '/': 'Why' } },
      }),
      problemsOf({ ...VALID, noScenario: { 'apps/web': { '/blog': '' } } }).map(
        (problem) => problem.split(':')[0],
      ),
    ];

    // Assert
    expect(problems).toEqual([
      [
        'noScenario.apps/web: /pricing is not a route of apps/web',
        'noScenario.apps/docs: apps/docs is not in apps',
      ],
      ['noScenario.apps/web./blog'],
    ]);
  });

  it('refuses a noMetadata app that is not deployed, a route it lacks, and no reason', () => {
    // Arrange & Act
    const problems = [
      problemsOf({
        ...VALID,
        noMetadata: { 'apps/web': { '/pricing': 'Why' }, 'apps/docs': { '/': 'Why' } },
      }),
      problemsOf({ ...VALID, noMetadata: { 'apps/web': { '/blog': '' } } }).map(
        (p) => p.split(':')[0],
      ),
    ];

    // Assert
    expect(problems).toEqual([
      [
        'noMetadata.apps/web: /pricing is not a route of apps/web',
        'noMetadata.apps/docs: apps/docs is not in apps',
      ],
      ['noMetadata.apps/web./blog'],
    ]);
  });

  it('accepts an app without a metadataBase, with the reason', () => {
    // Arrange
    const value = { ...VALID, noMetadataBase: { 'apps/web': 'No published address' } };

    // Act
    const read = readConfig(value, checkout());

    // Assert
    expect(read).toEqual({ config: value });
  });

  it('refuses a noMetadataBase app that is not deployed', () => {
    // Arrange & Act
    const problems = problemsOf({
      ...VALID,
      noMetadataBase: { 'apps/web': 'Why', 'apps/docs': 'Why' },
    });

    // Assert
    expect(problems).toEqual(['noMetadataBase.apps/docs: apps/docs is not in apps']);
  });

  it('refuses a noMetadataBase app with an empty reason', () => {
    // Arrange & Act
    const problems = problemsOf({ ...VALID, noMetadataBase: { 'apps/web': '' } });

    // Assert
    expect(problems.map((p) => p.split(':')[0])).toEqual(['noMetadataBase.apps/web']);
  });

  it('accepts components declared without a story', () => {
    // Arrange
    const value = { ...VALID, noStory: { 'apps/web': ['SiteAnalytics'] } };

    // Act
    const read = readConfig(value, checkout());

    // Assert
    expect(read).toEqual({ config: value });
  });

  it('accepts components declared without a story, each with its reason', () => {
    // Arrange
    const value = {
      ...VALID,
      noStory: { 'apps/web': { SiteAnalytics: 'Draws nothing.' } },
    };

    // Act
    const read = readConfig(value, checkout());

    // Assert
    expect(read).toEqual({ config: value });
  });

  it('refuses a component declared without a story for an empty reason', () => {
    // Arrange & Act
    const problems = problemsOf({
      ...VALID,
      noStory: { 'apps/web': { SiteAnalytics: '' } },
    });

    // Assert
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('noStory.apps/web');
  });

  it('refuses a noStory workspace that is not in the checkout', () => {
    // Arrange & Act
    const problems = problemsOf({
      ...VALID,
      noStory: { 'apps/docs': ['SiteAnalytics'] },
    });

    // Assert
    expect(problems).toEqual(['noStory.apps/docs: apps/docs is not a workspace']);
  });

  it('accepts a hidden coupling stated with its reason', () => {
    // Arrange
    const value = {
      ...VALID,
      acceptedCouplings: [
        { paths: ['apps/web/a.ts', 'scripts/b.mjs'], reason: 'One release bumps both.' },
      ],
    };

    // Act
    const read = readConfig(value, checkout());

    // Assert
    expect(read).toEqual({ config: value });
  });

  it.each([
    ['without a reason', { paths: ['apps/web/a.ts', 'scripts/b.mjs'] }, 'reason'],
    [
      'with a blank reason',
      { paths: ['apps/web/a.ts', 'scripts/b.mjs'], reason: '  ' },
      'reason',
    ],
    [
      'of one file with itself',
      { paths: ['apps/web/a.ts', 'apps/web/a.ts'], reason: 'x' },
      'paths',
    ],
  ])('refuses an accepted coupling %s', (_, entry, field) => {
    // Arrange & Act
    const problems = problemsOf({ ...VALID, acceptedCouplings: [entry] });

    // Assert
    expect(problems.map((p) => p.split(':')[0])).toEqual([
      `acceptedCouplings.0.${field}`,
    ]);
  });
});

describe('DEFAULT_CONFIG', () => {
  it('is this repository, from the constants the app reads', () => {
    // Arrange & Act & Assert
    expect(DEFAULT_CONFIG).toEqual({
      visits: { task: 'e2e', results: 'apps/e2e/test-results' },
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
          '/dimension/health/dead-code',
          '/dimension/health/dead-code/[kind]',
          '/dimension/health/styling',
          '/dimension/health/styling/[kind]',
        ],
      },
      noStory: {
        'apps/census': { Scene: expect.any(String) },
        'apps/visual-diff-ui': {
          ConsoleContents: expect.stringContaining('DashboardTemplate'),
          SetContents: expect.stringContaining('SetTemplate'),
          ReportContents: expect.stringContaining('ReportTemplate'),
          ComparisonContents: expect.stringContaining('ComparisonRoute'),
          ShotContents: expect.stringContaining('ShotView'),
        },
        'packages/next-kit': { SiteAnalytics: expect.any(String) },
        'packages/storybook-kit': { ThemedDocsContainer: expect.any(String) },
      },
      acceptedCouplings: [
        {
          paths: [
            'apps/e2e/steps/acceptance/fixtures.ts',
            'apps/e2e/scripts/suite-integrity.mjs',
          ],
          reason: expect.stringContaining('expected count'),
        },
        {
          paths: ['apps/census/lib/gaps.ts', 'apps/census/lib/validate.ts'],
          reason: expect.stringContaining('its mistakes'),
        },
      ],
    });
  });

  // Regression: #1012 declared the blog's exempt routes in config.ts and #1018
  // the census's in features.ts, each list missing the other's. census:measure
  // wrote its gaps under DEFAULT_CONFIG and the app derived them again under
  // FEATURE_MAP, so a measurement of main (#1015) wrote 30 gaps and failed the
  // gate on reading back 25.
  it('declares the same routes without a loading state as the map the app reads', () => {
    // Arrange & Act & Assert
    expect(DEFAULT_CONFIG.noLoading).toEqual(FEATURE_MAP.noLoading);
  });

  it('declares the same components without a story as the map the app reads', () => {
    // Arrange & Act & Assert
    expect(DEFAULT_CONFIG.noStory).toEqual(FEATURE_MAP.noStory);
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
  languages: ['ts'],
  language: 'ts',
  node: null,
  packageManager: { name: 'npm', from: 'lockfile' },
  monorepo: { tool: 'none', workspaces: 'none' },
  workspaces: [
    {
      name: 'landing',
      path: '.',
      language: 'ts',
      category: 'apps',
      framework: 'next',
      router: 'app',
    },
  ],
  tests: [{ workspace: '.', runner: 'none', config: null, coverage: false }],
  storybook: null,
  acceptance: { kind: 'playwright', specs: 3, paths: ['e2e'] },
  scaffolding: [],
  missing: [{ field: 'node', why: 'No .nvmrc, .node-version or engines.node' }],
};

describe('readDiscovery', () => {
  it('returns a discovery that passes its schema and names its repository', () => {
    // Arrange & Act
    const read = readDiscovery(DISCOVERY);

    // Assert
    expect(read).toEqual({ discovery: DISCOVERY });
  });

  it('refuses a value its schema refuses, naming every path', () => {
    // Arrange & Act
    const read = readDiscovery({ ...DISCOVERY, commit: 'HEAD', workspaces: [] });

    // Assert
    expect(read).toEqual({
      problems: [
        'commit: expected a 40-hex commit',
        'workspaces: Too small: expected array to have >=1 items',
      ],
    });
  });

  it('refuses a discovery with no GitHub repository: a measurement names one', () => {
    // Arrange & Act
    const read = readDiscovery({ ...DISCOVERY, repo: null });

    // Assert
    expect(read).toEqual({
      problems: [
        'repo: the discovery names no owner/name, and a measurement has to (origin is not on GitHub)',
      ],
    });
  });
});

describe('configFromDiscovery', () => {
  it('is a config with no Storybook, no shared config, no pseudo-workspace and no feature', () => {
    // Arrange & Act
    const config = configFromDiscovery({ ...DISCOVERY, repo: 'someone/landing' });

    // Assert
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
    // Arrange & Act
    const config = configFromDiscovery({
      ...DISCOVERY,
      repo: 'someone/shop',
      workspaces: [
        {
          name: 'web',
          path: 'apps/web',
          language: 'ts',
          category: 'apps',
          framework: 'vite',
          router: 'none',
        },
        {
          name: 'api',
          path: 'apps/api',
          language: 'ts',
          category: 'apps',
          framework: 'express',
          router: 'none',
        },
        {
          name: 'ui',
          path: 'packages/ui',
          language: 'ts',
          category: 'packages',
          framework: 'none',
          router: 'none',
        },
      ],
    });

    // Assert
    expect(config.apps).toEqual({ web: 'apps/web', api: 'apps/api' });
  });

  it('keeps the Storybook workspace the discovery found', () => {
    // Arrange & Act
    const config = configFromDiscovery({
      ...DISCOVERY,
      repo: 'someone/landing',
      storybook: { workspace: '.', version: '10.0.0' },
    });

    // Assert
    expect(config.storybook).toBe('.');
  });
});

describe('a census.config.json that leaves fields out (overrides)', () => {
  it('reads a file with every required field as complete, as every one written before discovery is', () => {
    // Act & Assert
    expect(statesEveryField(VALID)).toBe(true);
    expect(statesEveryField(DEFAULT_CONFIG)).toBe(true);
  });

  it('reads a file missing a required field as a set of overrides', () => {
    // Arrange
    const { features: _features, ...partial } = VALID;

    // Act & Assert
    expect(statesEveryField(partial)).toBe(false);
    expect(statesEveryField({})).toBe(false);
  });

  it('leaves a value that is not an object to the whole-file check, which names it', () => {
    // Act & Assert
    expect(statesEveryField('nope')).toBe(true);
  });

  it('parses the fields an override file states, and only those', () => {
    // Arrange & Act
    const read = parseOverrides({ repo: 'climaa/shop', localFeatures: [] });

    // Assert
    expect(read).toEqual({ overrides: { repo: 'climaa/shop', localFeatures: [] } });
  });

  it('checks each stated field as the whole file would, naming where it is wrong', () => {
    // Arrange & Act
    const read = parseOverrides({ repo: 'shop', apps: { web: '' }, extra: true });

    // Assert
    expect('problems' in read && read.problems).toEqual([
      'repo: expected owner/name',
      'apps.web: Too small: expected string to have >=1 characters',
      'census.config.json: Unrecognized key: "extra"',
    ]);
  });

  it('tolerates a feature mapped to no app only when told the features were attributed by discovery', () => {
    // Arrange
    const config = { ...VALID, features: { smoke: 'web' }, localFeatures: [] };
    const where = checkout();

    // Act & Assert
    expect(configProblems(config, where)).toEqual([
      'features: visual-diff-flow.feature is not mapped to an app',
    ]);
    expect(configProblems(config, where, { everyFeature: false })).toEqual([]);
  });
});
