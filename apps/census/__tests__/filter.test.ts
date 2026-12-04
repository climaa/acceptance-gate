import { describe, expect, it } from 'vitest';

import {
  ALL_WORKSPACES,
  NO_FILTER,
  OTHER_WORKSPACES,
  dimensionAt,
  dimensionHref,
  filterChips,
  filterGaps,
  filterHref,
  foldGaps,
  gapRows,
  gapWorkspaceOptions,
  parseFilter,
  pickGaps,
} from '@/lib/filter.ts';
import { sample } from './sample';

const params = (query: string) => new URLSearchParams(query);

describe('parseFilter', () => {
  it('reads the dimension from the path and the category from the query', () => {
    expect(parseFilter(params('category=apps'), '/dimension/code')).toEqual({
      dimension: 'code',
      category: 'apps',
    });
  });

  it('ignores a value that names nothing', () => {
    expect(parseFilter(params('category=all'), '/dimension/layers')).toEqual(NO_FILTER);
  });

  it('reads no dimension from a query, which no longer names one', () => {
    expect(parseFilter(params('dimension=code'), '/')).toEqual(NO_FILTER);
  });

  it('is no filter on the home without a query', () => {
    expect(parseFilter(params(''))).toEqual(NO_FILTER);
  });
});

describe('dimensionAt', () => {
  it.each([
    ['/dimension/visual', 'visual'],
    ['/dimension/health/', 'health'],
    ['/', null],
    ['/dimension', null],
    ['/dimension/visual/more', null],
    ['/packages-ui', null],
  ])('reads %s as %s', (pathname, dimension) => {
    expect(dimensionAt(pathname)).toBe(dimension);
  });

  it('is where dimensionHref points', () => {
    expect(dimensionAt(dimensionHref('acceptance'))).toBe('acceptance');
  });
});

describe('gapRows', () => {
  it('is every gap with its workspace category and anchor, in file order', () => {
    // Act
    const rows = gapRows(sample().measurement);

    // Assert
    expect(rows).toHaveLength(57);
    expect(rows[0]).toMatchObject({
      title: '@gate/links: measure coverage',
      workspace: '@gate/links',
      category: 'packages',
      anchor: 'gap-unmeasured-workspace:packages/links',
    });
    expect(rows[0]?.workspaceHref).toBe('/links');
  });

  it("carries the prompt that fixes each gap, named by its workspace's path", () => {
    // Act
    const rows = gapRows(sample().measurement);

    // Assert
    expect(rows[0]?.prompt).toBe(
      "/sc:implement measure coverage in packages/links: a vitest coverage run whose summary the census reads, beside the workspace's existing tests",
    );
  });

  it("links a gap to its workspace's whole-path address when another shares the folder name", () => {
    // Arrange
    const { measurement } = sample();
    const twin = {
      ...measurement,
      workspaces: measurement.workspaces.map((ws) =>
        ws.name === '@gate/links' ? { ...ws, path: 'apps/ui' } : ws,
      ),
    };

    // Act
    const rows = gapRows(twin);

    // Assert
    expect(rows[0]?.workspaceHref).toBe('/apps-ui');
  });
});

describe('filterGaps', () => {
  const { measurement } = sample();
  const rows = gapRows(measurement);

  it('keeps every gap with no filter', () => {
    expect(filterGaps(rows, NO_FILTER)).toHaveLength(measurement.gaps.length);
  });

  it('narrows to one dimension', () => {
    // Act
    const gaps = filterGaps(rows, { dimension: 'code', category: null });

    // Assert
    expect(gaps).toHaveLength(9);
    expect(new Set(gaps.map((g) => g.dimension))).toEqual(new Set(['code']));
  });

  it('narrows to the workspaces of one category', () => {
    const gaps = filterGaps(rows, { dimension: null, category: 'scripts' });

    expect(gaps.map((g) => g.workspace)).toEqual(['scripts/', '.sandcastle/']);
  });

  it('combines both', () => {
    const gaps = filterGaps(rows, { dimension: 'acceptance', category: 'packages' });

    expect(gaps).toEqual([]);
  });

  it('leaves Health empty outside an audit, where a Health value is never a gap', () => {
    expect(filterGaps(rows, { dimension: 'health', category: null })).toEqual([]);
  });
});

describe('filterHref', () => {
  it('sets one key and keeps the other', () => {
    const filter = { dimension: 'code', category: 'apps' } as const;

    expect(filterHref(filter, { dimension: 'visual' })).toBe(
      '/dimension/visual?category=apps',
    );
  });

  it('is the dimension’s page alone when no category is set', () => {
    expect(filterHref(NO_FILTER, { dimension: 'health' })).toBe('/dimension/health');
  });

  it('goes home with the category when the dimension is cleared', () => {
    const filter = { dimension: 'code', category: 'apps' } as const;

    expect(filterHref(filter, { dimension: null })).toBe('/?category=apps');
  });

  it('clears a key, and is the bare home with nothing left', () => {
    expect(filterHref({ dimension: 'code', category: null }, { dimension: null })).toBe(
      '/',
    );
  });
});

describe('filterChips', () => {
  it('is one removable chip per key set, each removing only itself', () => {
    expect(filterChips({ dimension: 'code', category: 'apps' })).toEqual([
      { label: 'dimension: code', href: '/?category=apps' },
      { label: 'category: apps', href: '/dimension/code' },
    ]);
  });

  it('is empty with no filter', () => {
    expect(filterChips(NO_FILTER)).toEqual([]);
  });
});

describe('gapWorkspaceOptions', () => {
  const at = (...workspaces: string[]) => workspaces.map((workspace) => ({ workspace }));

  it('names the four workspaces with most gaps and counts the rest as other', () => {
    // Arrange
    const rows = gapRows(sample().measurement);

    // Act
    const options = gapWorkspaceOptions(rows);

    // Assert
    expect(options?.map((o) => o.label)).toEqual([
      'All',
      'visual-diff-ui 20',
      'blog 19',
      'manual 9',
      'storybook 2',
      'other 7',
    ]);
  });

  it('names every workspace when only one would be left for other', () => {
    // Act
    const options = gapWorkspaceOptions(
      at('@gate/a', '@gate/b', '@gate/c', '@gate/d', '@gate/e'),
    );

    // Assert
    expect(options?.map((o) => o.value)).toEqual([
      ALL_WORKSPACES,
      '@gate/a',
      '@gate/b',
      '@gate/c',
      '@gate/d',
      '@gate/e',
    ]);
  });

  it('breaks a tie by the name a segment shows, scope dropped', () => {
    // Act
    const options = gapWorkspaceOptions(at('@gate/zeta', 'scripts/', '@gate/alpha'));

    // Assert
    expect(options?.map((o) => o.label)).toEqual([
      'All',
      'alpha 1',
      'scripts/ 1',
      'zeta 1',
    ]);
  });

  it('offers no choice when every gap sits in one workspace', () => {
    expect(gapWorkspaceOptions(at('@gate/blog', '@gate/blog'))).toBeNull();
  });
});

describe('pickGaps', () => {
  const rows = gapRows(sample().measurement);
  const options = gapWorkspaceOptions(rows);

  it('keeps one named workspace', () => {
    const picked = pickGaps(rows, '@gate/manual', options);

    expect(picked).toHaveLength(9);
    expect(new Set(picked.map((g) => g.workspace))).toEqual(new Set(['@gate/manual']));
  });

  it('keeps every workspace no segment names under other', () => {
    // Act
    const picked = pickGaps(rows, OTHER_WORKSPACES, options);

    // Assert
    expect(picked).toHaveLength(7);
    expect(picked.map((g) => g.workspace)).not.toContain('@gate/storybook');
  });

  it('keeps everything on All, or with no filter to choose from', () => {
    expect(pickGaps(rows, ALL_WORKSPACES, options)).toHaveLength(rows.length);
    expect(pickGaps(rows, '@gate/manual', null)).toHaveLength(rows.length);
  });
});

describe('foldGaps', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => i);

  it('shows the first ten and counts the rest', () => {
    expect(foldGaps(twelve, false)).toEqual({ rows: twelve.slice(0, 10), more: 2 });
  });

  it('shows everything when expanded, or when ten or fewer', () => {
    expect(foldGaps(twelve, true)).toEqual({ rows: twelve, more: 0 });
    expect(foldGaps(twelve.slice(0, 10), false).more).toBe(0);
  });
});
