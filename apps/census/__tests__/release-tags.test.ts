import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import manifest from '../package.json';

/**
 * The two `<meta>` tags that say what is being served: the release, from this
 * app's own manifest, and the commit, from the variable Vercel sets. Census reads
 * both off the published page. The layout reads the variable once, when its module
 * loads, so each case loads it again.
 */
vi.mock('@/components/Filtered', () => ({ FilteredFrame: () => null }));
vi.mock('@/app/home-view', () => ({
  loadHomeView: async () => ({ repoName: 'portafolio' }),
}));

const releaseTags = async () => {
  const { generateMetadata } = await import('@/app/layout');

  return (await generateMetadata()).other;
};

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the release tags in the layout metadata', () => {
  it('name the manifest version and the commit the build was cut from', async () => {
    // Arrange
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'c03ef857');

    // Act
    const tags = await releaseTags();

    // Assert
    expect(tags).toEqual({ 'app-version': manifest.version, 'app-commit': 'c03ef857' });
  });

  // Unset is any build off Vercel; empty is a project whose system variables are
  // switched off. Neither may print a tag with nothing in it.
  it.each([
    ['unset', undefined],
    ['empty', ''],
  ])('name no commit when the variable is %s', async (_, sha) => {
    // Arrange
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', sha);

    // Act
    const tags = await releaseTags();

    // Assert
    expect(tags).toEqual({ 'app-version': manifest.version });
  });

  // A page rendered after the build reads the server's environment, not the
  // build's, unless the config inlines the variable.
  it('take the commit from the build, not from the server', async () => {
    // Arrange
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'c03ef857');

    // Act
    const { default: config } = await import('../next.config.mjs');

    // Assert
    expect(config.env?.VERCEL_GIT_COMMIT_SHA).toBe('c03ef857');
  });
});
