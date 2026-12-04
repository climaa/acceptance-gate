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

describe('frameAt on a workspace page', () => {
  it('crumbs through the category to the workspace, which the sidebar lights', () => {
    const frame = frameAt(view, NO_FILTER, '/ui');

    expect(frame.breadcrumb).toEqual([
      { label: 'acceptance-gate', href: GITHUB },
      { label: 'census', href: '/' },
      { label: 'packages', href: '/?category=packages' },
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

  it.each(['/dimension/layers', '/dimension', '/ui/more'])(
    'reads %s as a miss',
    (pathname) => {
      expect(frameAt(view, NO_FILTER, pathname).breadcrumb.at(-1)).toEqual({
        label: 'Not found',
      });
    },
  );

  it.each(['/', '/dimension/visual', '/dimension/visual/'])(
    'keeps the filters at %s, which a page answers',
    (pathname) => {
      expect(frameAt(view, NO_FILTER, pathname).band).toBe('filters');
    },
  );
});
