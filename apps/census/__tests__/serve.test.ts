import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { routerFiles } from '@/lib/collect/router-files.ts';
import { routeStates } from '@/lib/collect/routes.ts';
import { DEFAULT_CONFIG, readConfig, type Checkout } from '@/lib/config.ts';
import { featureName } from '@/lib/features.ts';

/**
 * `serve`: what a repository states about an app so that its layout shift can be
 * measured. A wrong entry has to stop the run by name: the app would otherwise be
 * left out, or measured on the wrong pages, with nothing on the page to say so.
 */
const VALID = {
  repo: 'climaa/landing-lab',
  storybook: null,
  sharedVitestConfig: null,
  pseudoWorkspaces: [],
  apps: { web: 'apps/web' },
  features: {},
  localFeatures: [],
};

const CHECKOUT: Checkout = {
  has: (p) => p === 'apps/web/package.json',
  featureNames: [],
  routes: (p) => (p === 'apps/web' ? ['/', '/blog/[slug]', '/changelog'] : []),
  tracks: (p) => p === 'designs/exports',
};

const problemsOf = (serve: unknown) => {
  const read = readConfig({ ...VALID, serve }, CHECKOUT);
  return 'problems' in read ? read.problems : [];
};

describe('a serve entry', () => {
  it('is kept whole when the checkout can answer for it', () => {
    // Arrange
    const serve = {
      'apps/web': {
        url: 'https://example.com',
        local: false,
        env: { DATA_DIR: 'fixtures/empty' },
        paths: ['/blog/sample'],
        reads: ['designs/exports'],
        localSkip: { '/changelog': 'built from fixture releases' },
        worked: { '/blog/[slug]': 'PR #1250' },
      },
    };

    // Act
    const read = readConfig({ ...VALID, serve }, CHECKOUT);

    // Assert
    expect(read).toEqual({ config: { ...VALID, serve } });
  });

  it.each([
    [
      'an app that is not deployed',
      { 'apps/wbe': { url: 'https://example.com' } },
      ['serve.apps/wbe: apps/wbe is not in apps'],
    ],
    [
      'an address that is not https',
      { 'apps/web': { url: 'http://example.com' } },
      ['serve.apps/web.url: expected an https address'],
    ],
    [
      'an entry with nothing to measure',
      { 'apps/web': { local: false } },
      ['serve.apps/web: no url and local is false, so nothing is measured'],
    ],
    [
      'a path git tracks nothing at',
      { 'apps/web': { reads: ['designs/exports', 'designs/export'] } },
      ['serve.apps/web.reads.1: git tracks no file at designs/export'],
    ],
    [
      'a path outside the repository',
      { 'apps/web': { reads: ['../secrets'] } },
      ['serve.apps/web.reads.0: a path from the root of the repository'],
    ],
    [
      'an address with no leading slash',
      { 'apps/web': { paths: ['blog/a'] } },
      ['serve.apps/web.paths.0: a path starts with /'],
    ],
    [
      'a route its app does not have, skipped or worked on',
      { 'apps/web': { localSkip: { '/news': 'why' }, worked: { '/blog': 'PR #1' } } },
      [
        'serve.apps/web.localSkip: /news is not a route of apps/web',
        'serve.apps/web.worked: /blog is not a route of apps/web',
      ],
    ],
  ])('refuses %s, by name', (_what, serve, expected) => {
    // Act
    const problems = problemsOf(serve);

    // Assert
    expect(problems).toEqual(expected);
  });

  it('refuses a field it does not know', () => {
    // Act
    const problems = problemsOf({ 'apps/web': { secret: 'x' } });

    // Assert
    expect(problems.join('\n')).toContain('secret');
  });
});

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const tracked = (...paths: string[]) =>
  execFileSync('git', ['ls-files', '--', ...paths], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);

/** This checkout, read as `census:measure` reads it. */
const HERE: Checkout = {
  has: (p) => existsSync(path.join(ROOT, p)),
  featureNames: tracked('apps/e2e/features/**/*.feature').map(featureName),
  routes: (p) => routeStates(routerFiles(tracked(p), p, 'app').files).map((r) => r.route),
  tracks: (p) => tracked(p).length > 0,
};
const committed = () =>
  JSON.parse(readFileSync(path.join(ROOT, 'apps/census/serve.json'), 'utf8')) as Record<
    string,
    object
  >;

describe('the committed serve.json', () => {
  it('has no problem against this checkout, and names the four sites', () => {
    // Arrange
    const serve = committed();

    // Act
    const read = readConfig({ ...DEFAULT_CONFIG, serve }, HERE);

    // Assert
    expect(read).toEqual({ config: { ...DEFAULT_CONFIG, serve } });
    expect(Object.keys(serve)).toEqual([
      'apps/blog',
      'apps/manual',
      'apps/census',
      'apps/visual-diff-ui',
    ]);
  });

  it('stops the run by name when an app is misspelled', () => {
    // Arrange
    const { 'apps/blog': blog, ...rest } = committed();

    // Act
    const read = readConfig(
      { ...DEFAULT_CONFIG, serve: { 'apps/blgo': blog, ...rest } },
      HERE,
    );

    // Assert
    expect(read).toEqual({ problems: ['serve.apps/blgo: apps/blgo is not in apps'] });
  });
});
