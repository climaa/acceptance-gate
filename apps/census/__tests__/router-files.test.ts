import { describe, expect, it } from 'vitest';

import { onlyMisses, routerFiles, withoutMissPages } from '@/lib/collect/router-files.ts';

describe('routerFiles', () => {
  it("lists an app's `app/` files relative to it, and no other workspace's", () => {
    // Arrange
    const files = [
      'apps/web/app/page.tsx',
      'apps/web/app/blog/[slug]/page.tsx',
      'apps/web/lib/a.ts',
      'apps/web-admin/app/page.tsx',
    ];

    // Act
    const found = routerFiles(files, 'apps/web', 'app');

    // Assert
    expect(found).toEqual({
      at: 'apps/web/app',
      files: ['page.tsx', 'blog/[slug]/page.tsx'],
    });
  });

  it('reads `src/app/` when there is no `app/`', () => {
    // Arrange
    const files = ['apps/web/src/app/page.tsx', 'apps/web/src/lib/app.ts'];

    // Act
    const found = routerFiles(files, 'apps/web', 'app');

    // Assert
    expect(found).toEqual({ at: 'apps/web/src/app', files: ['page.tsx'] });
  });

  it('reads `pages/` when asked for it, beside an `app/`', () => {
    // Arrange
    const files = ['apps/web/app/page.tsx', 'apps/web/pages/about.tsx'];

    // Act
    const found = routerFiles(files, 'apps/web', 'pages');

    // Assert
    expect(found).toEqual({ at: 'apps/web/pages', files: ['about.tsx'] });
  });

  it('reads a repository that is one app, whose path is `.`', () => {
    // Arrange & Act
    const found = routerFiles(['app/page.tsx', 'README.md'], '.', 'app');

    // Assert
    expect(found).toEqual({ at: 'app', files: ['page.tsx'] });
  });

  it('is empty for a workspace with no router', () => {
    // Arrange & Act
    const found = routerFiles(['packages/ui/src/index.ts'], 'packages/ui', 'app');

    // Assert
    expect(found).toEqual({ at: '', files: [] });
  });
});

const MISS = `import { notFound } from 'next/navigation';

/** Every address that is no page: export default function Real() {} */
export const dynamicParams = true;

export default function MissingPage(): never {
  notFound();
}
`;

describe('onlyMisses', () => {
  it.each([
    ['a function that throws the miss', MISS],
    [
      'an async one that returns it',
      'export default async function P() { return notFound(); }',
    ],
    ['an arrow', 'export default () => { notFound(); };'],
  ])('is true for %s', (_what, source) => {
    // Arrange & Act
    const misses = onlyMisses(source);

    // Assert
    expect(misses).toBe(true);
  });

  it.each([
    [
      'a page that misses only an unknown slug',
      'export default function P({ doc }) { if (!doc) { notFound(); } return <Doc />; }',
    ],
    [
      'a page with a helper after it that misses',
      'export default function P() { return <Doc /> }\nfunction miss() { notFound(); }',
    ],
    ['a page that never misses', 'export default function P() { return <Doc />; }'],
  ])('is false for %s', (_what, source) => {
    // Arrange & Act
    const misses = onlyMisses(source);

    // Assert
    expect(misses).toBe(false);
  });
});

describe('withoutMissPages', () => {
  it('leaves out a catch-all page that only calls notFound(), and keeps the others', () => {
    // Arrange
    const sources: Record<string, string> = {
      '[locale]/page.tsx': MISS,
      '[locale]/[...missing]/page.tsx': MISS,
      '[[...rest]]/page.tsx': MISS,
      'docs/[...path]/page.tsx': 'export default function Docs() { return <Doc />; }',
    };

    // Act
    const kept = withoutMissPages(Object.keys(sources), (file) => sources[file]!);

    // Assert
    expect(kept).toEqual(['[locale]/page.tsx', 'docs/[...path]/page.tsx']);
  });
});
