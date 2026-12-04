import { describe, expect, it } from 'vitest';

import { NO_FILTER } from '@/lib/filter.ts';
import { frameAt } from '@/lib/frame.ts';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample';

const GITHUB = 'https://github.com/climaa/acceptance-gate';
const view = homeView(sample(), SAMPLE_DAY);

describe('frameAt on the home', () => {
  it('crumbs to the overview and lights it, with the filter band', () => {
    const frame = frameAt(view, NO_FILTER, '/');

    expect(frame.breadcrumb).toEqual([
      { label: 'acceptance-gate', href: GITHUB },
      { label: 'census', href: '/' },
      { label: 'Overview' },
    ]);
    expect(frame.dimensions.filter((d) => d.current).map((d) => d.id)).toEqual([
      'overview',
    ]);
    expect(frame.workspaces.some((ws) => ws.current)).toBe(false);
    expect(frame.band).toBe('filters');
  });

  it('crumbs to and lights the dimension a filter names', () => {
    const frame = frameAt(view, { dimension: 'code', category: null }, '/');

    expect(frame.breadcrumb.at(-1)).toEqual({ label: 'Code' });
    expect(frame.dimensions.filter((d) => d.current).map((d) => d.id)).toEqual(['code']);
  });
});

describe('frameAt on a category’s page', () => {
  const APPS = { dimension: null, category: 'apps' } as const;

  it('crumbs through the overview to the category', () => {
    const frame = frameAt(view, APPS, '/category/apps');

    expect(frame.breadcrumb.slice(2)).toEqual([
      { label: 'Overview', href: '/' },
      { label: 'apps' },
    ]);
    expect(frame.band).toBe('filters');
  });

  it('crumbs through the dimension’s own page on a dimension’s page of the category', () => {
    const filter = { dimension: 'code', category: 'apps' } as const;

    const frame = frameAt(view, filter, '/dimension/code/category/apps');

    expect(frame.breadcrumb.slice(2)).toEqual([
      { label: 'Code', href: '/dimension/code' },
      { label: 'apps' },
    ]);
    expect(frame.dimensions.filter((d) => d.current).map((d) => d.id)).toEqual(['code']);
  });

  it('counts the category’s gaps, in the sidebar and in the band', () => {
    const frame = frameAt(view, APPS, '/category/apps');

    expect(frame.dimensions.map((d) => d.count)).toEqual([51, 4, 45, 2, 0]);
    expect(frame.filters?.dimensions.map((o) => o.label)).toEqual([
      'All 51',
      'Code 4',
      'Visual 45',
      'Acceptance 2',
      'Health 0',
    ]);
  });

  it('links each sidebar row to the category’s page of it', () => {
    const frame = frameAt(view, APPS, '/category/apps');

    expect(frame.dimensions.map((d) => d.href)).toEqual([
      '/category/apps',
      '/dimension/code/category/apps',
      '/dimension/visual/category/apps',
      '/dimension/acceptance/category/apps',
      '/dimension/health/category/apps',
    ]);
  });

  it('lists the category’s workspaces alone, at their own addresses', () => {
    const frame = frameAt(view, APPS, '/category/apps');

    expect(frame.workspaces.map((ws) => ws.category)).toEqual(
      Array.from({ length: 5 }, () => 'apps'),
    );
    expect(frame.workspaces.map((ws) => ws.href)).toContain('/blog');
  });

  it('counts the repository’s gaps on the home', () => {
    expect(frameAt(view, NO_FILTER, '/').filters?.dimensions[0]?.label).toBe('All 57');
  });
});

describe('frameAt on a workspace page', () => {
  it('crumbs through the category to the workspace, which the sidebar lights', () => {
    const frame = frameAt(view, NO_FILTER, '/ui');

    expect(frame.breadcrumb).toEqual([
      { label: 'acceptance-gate', href: GITHUB },
      { label: 'census', href: '/' },
      { label: 'packages', href: '/category/packages' },
      { label: '@gate/ui' },
    ]);
    expect(frame.workspaces.filter((ws) => ws.current).map((ws) => ws.name)).toEqual([
      '@gate/ui',
    ]);
    expect(frame.dimensions.some((d) => d.current)).toBe(false);
  });

  it('draws the band with the measurement alone: there is nothing to filter', () => {
    expect(frameAt(view, NO_FILTER, '/blog').band).toBe('meta');
  });

  it('ignores a trailing slash', () => {
    const frame = frameAt(view, NO_FILTER, '/blog/');

    expect(frame.breadcrumb.at(-1)).toEqual({ label: '@gate/blog' });
  });
});

describe('frameAt with nothing measured', () => {
  it('reads a workspace’s old address as a miss: no workspace is listed to answer it', () => {
    const empty = homeView({ state: 'empty' }, SAMPLE_DAY);

    const frame = frameAt(empty, NO_FILTER, '/ui');

    expect(frame.band).toBe('meta');
    expect(frame.workspaces).toEqual([]);
  });

  it('keeps the home’s frame on the home', () => {
    const empty = homeView({ state: 'empty' }, SAMPLE_DAY);

    expect(frameAt(empty, NO_FILTER, '/').band).toBe('filters');
  });
});

describe('frameAt for another repository', () => {
  it('crumbs to the repository the measurement measures', () => {
    const local = {
      ...view,
      repoName: 'landing-lab',
      githubHref: 'https://github.com/climaa/landing-lab',
    };

    const frame = frameAt(local, NO_FILTER, '/');

    expect(frame.breadcrumb[0]).toEqual({
      label: 'landing-lab',
      href: 'https://github.com/climaa/landing-lab',
    });
  });
});

describe('frameAt at an address no page answers', () => {
  it('crumbs to the miss, lights nothing and offers no filter', () => {
    const frame = frameAt(view, NO_FILTER, '/no-such-page');

    expect(frame.breadcrumb).toEqual([
      { label: 'acceptance-gate', href: GITHUB },
      { label: 'census', href: '/' },
      { label: 'Not found' },
    ]);
    expect(frame.dimensions.some((d) => d.current)).toBe(false);
    expect(frame.workspaces.some((ws) => ws.current)).toBe(false);
    expect(frame.band).toBe('meta');
  });

  it.each([
    '/dimension/layers',
    '/dimension',
    '/ui/more',
    '/category',
    '/category/tools',
    '/dimension/code/category/tools',
  ])('reads %s as a miss', (pathname) => {
    expect(frameAt(view, NO_FILTER, pathname).breadcrumb.at(-1)).toEqual({
      label: 'Not found',
    });
  });

  it.each([
    '/',
    '/dimension/visual',
    '/dimension/visual/',
    '/category/scripts',
    '/dimension/visual/category/scripts',
  ])('keeps the filters at %s, which a page answers', (pathname) => {
    expect(frameAt(view, NO_FILTER, pathname).band).toBe('filters');
  });
});
