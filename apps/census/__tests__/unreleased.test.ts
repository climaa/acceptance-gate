import { describe, expect, it } from 'vitest';

import {
  type BuiltFrom,
  type Published,
  publishedIn,
  unreleasedOf,
} from '@/lib/collect/unreleased.ts';
import serve from '@/serve.json';

/**
 * Whether a checkout has code its published app does not. It decides if the local
 * build is measured, and if a good local reading may close production's gap, so
 * both a missed change and an invented one would publish a wrong verdict.
 */
const COMMIT = 'a'.repeat(40);
const TAG = 'refs/tags/v1.19.0';

/** This repository's four apps, as `pnpm --filter-prod '<name>...' ls` lists them. */
const shared = ['packages/links', 'packages/logger', 'packages/ui'];
const APPS: Record<string, BuiltFrom> = {
  blog: { app: 'apps/blog', dependencies: shared },
  manual: {
    app: 'apps/manual',
    dependencies: [...shared, 'packages/manual-kit'],
    reads: serve['apps/manual'].reads,
  },
  census: { app: 'apps/census', dependencies: [...shared, 'packages/visual-diff'] },
  console: {
    app: 'apps/visual-diff-ui',
    dependencies: [...shared, 'packages/visual-diff'],
    reads: serve['apps/visual-diff-ui'].reads,
  },
};

/** What each published ref changed; git has no other. */
const git = (changes: Record<string, string[]>) => ({
  resolves: (ref: string) => ref in changes,
  changedSince: (ref: string) => changes[ref]!,
});

const stateFor = (app: string, file: string) =>
  unreleasedOf({ commit: COMMIT }, git({ [COMMIT]: [file] }), APPS[app]!).unreleased
    .state;

describe('unreleasedOf, which files count', () => {
  it.each([
    ['a .feature', 'apps/e2e/features/acceptance/blog.feature', ['manual']],
    ['a baseline', 'packages/visual-diff/__baselines__/atoms__x.png', ['console']],
    ['the lockfile', 'pnpm-lock.yaml', ['blog', 'manual', 'census', 'console']],
    ['a patch', 'patches/next.patch', ['blog', 'manual', 'census', 'console']],
    ['an app’s own code', 'apps/blog/app/page.tsx', ['blog']],
    ['content the blog serves', 'apps/blog/content/posts/a.mdx', ['blog']],
    [
      'fixtures the console serves',
      'apps/visual-diff-ui/fixtures/sample/a.json',
      ['console'],
    ],
    [
      'a package only two apps reach',
      'packages/visual-diff/src/tile.mjs',
      ['census', 'console'],
    ],
    ['a test', 'apps/blog/__tests__/post.test.ts', []],
    ['a story', 'packages/ui/src/atoms/Text/Text.stories.tsx', []],
    ['a screen story’s sample', 'apps/census/app/_screens/sample.ts', []],
    ['another app whose path begins the same', 'apps/blog-old/app/page.tsx', []],
    ['a workflow', '.github/workflows/pr.yml', []],
  ])('counts %s alone for the apps built from it', (_what, file, expected) => {
    // Act
    const some = Object.keys(APPS).filter((app) => stateFor(app, file) === 'some');

    // Assert
    expect(some).toEqual(expected);
  });

  it('counts every file of an app at the root of its repository', () => {
    // Arrange
    const builtFrom = { app: '.', dependencies: [] };

    // Act
    const { unreleased } = unreleasedOf(
      { commit: COMMIT },
      git({ [COMMIT]: ['app/page.tsx'] }),
      builtFrom,
    );

    // Assert
    expect(unreleased).toEqual({ state: 'some' });
  });
});

describe('unreleasedOf, what is published', () => {
  const of = (published: Published, changes: Record<string, string[]>) =>
    unreleasedOf(published, git(changes), APPS.blog!);

  it('has nothing unreleased when main shipped without a release, though the tag is old', () => {
    // Act
    const release = of(
      { version: '1.19.0', commit: COMMIT },
      { [COMMIT]: [], [TAG]: ['apps/blog/app/page.tsx'] },
    );

    // Assert
    expect(release).toEqual({ unreleased: { state: 'none' }, deployed: COMMIT });
  });

  it('compares with the version’s tag when no commit is stated', () => {
    // Act
    const release = of({ version: '1.19.0' }, { [TAG]: ['apps/blog/app/page.tsx'] });

    // Assert
    expect(release).toEqual({ unreleased: { state: 'some' }, deployed: TAG });
  });

  it('does not know with a commit git does not have, and never takes the tag for it', () => {
    // Act
    const release = of({ version: '1.19.0', commit: COMMIT }, { [TAG]: [] });

    // Assert
    expect(release).toEqual({
      unreleased: {
        state: 'unknown',
        reason: 'git does not have the published commit aaaaaaa',
      },
    });
  });

  it.each([
    ['a missing tag', { version: '1.19.0' }, 'git has no tag v1.19.0'],
    ['no tag in the page', {}, 'neither its version nor its commit'],
  ])('does not know with %s, and says why', (_what, published, reason) => {
    // Act
    const { unreleased, deployed } = of(published, {});

    // Assert
    expect(unreleased).toEqual({
      state: 'unknown',
      reason: expect.stringContaining(reason),
    });
    expect(deployed).toBeUndefined();
  });
});

describe('publishedIn', () => {
  it('reads both tags wherever they are, the body included', () => {
    // Arrange
    const html = `<html><body><p>x</p><meta name="app-version" content="1.19.0"/><meta name="app-commit" content="${COMMIT}"/></body></html>`;

    // Act
    const published = publishedIn(html);

    // Assert
    expect(published).toEqual({ version: '1.19.0', commit: COMMIT });
  });

  it('takes nothing that is not a version or a commit: both are handed to git', () => {
    // Arrange
    const html =
      '<meta name="app-version" content="--upload-pack=x"/><meta name="app-commit" content="main"/>';

    // Act
    const published = publishedIn(html);

    // Assert
    expect(published).toEqual({});
  });
});
