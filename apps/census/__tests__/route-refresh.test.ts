import { describe, expect, it } from 'vitest';

import { statesOf } from '@/lib/overview.ts';
import { refreshRoutes } from '@/lib/route-refresh.ts';
import { BLOG_FILES, CONSOLE_FILES, MANUAL_FILES } from './route-files.ts';
import { sample } from './sample.ts';

const isBlogRoute = (g: { kind: string; workspace: string }) =>
  g.kind === 'route-state-missing' && g.workspace === '@gate/blog';

describe('refreshRoutes', () => {
  it('counts a loading.tsx the measurement has not seen, and drops its route from the row', () => {
    const { measurement, map } = sample();
    const files = { 'apps/blog': [...BLOG_FILES, '(site)/about/loading.tsx'] };

    const refreshed = refreshRoutes(measurement, files, map);

    const before = statesOf(measurement, map);
    const after = statesOf(refreshed, map);
    expect(after.pies[0]).toEqual({ ...before.pies[0], own: 4, none: 12 });
    expect(after.heading).toBe('12 routes without loading');
    const blog = after.withoutLoading.find((row) => row.app === 'blog')!;
    expect(blog.routes).not.toContain('/about');
    expect(blog.routes).toHaveLength(4);
    expect(refreshed.gaps.filter((g) => !isBlogRoute(g))).toEqual(
      measurement.gaps.filter((g) => !isBlogRoute(g)),
    );
  });

  it('keeps every other part of the measurement as it was', () => {
    const { measurement, map } = sample();

    const refreshed = refreshRoutes(measurement, { 'apps/blog': BLOG_FILES }, map);

    const blogOf = (m: typeof measurement) =>
      m.workspaces.find((ws) => ws.path === 'apps/blog')!;
    expect({ ...refreshed, gaps: [], workspaces: [] }).toEqual({
      ...measurement,
      gaps: [],
      workspaces: [],
    });
    expect(refreshed.workspaces.filter((ws) => ws.path !== 'apps/blog')).toEqual(
      measurement.workspaces.filter((ws) => ws.path !== 'apps/blog'),
    );
    expect(blogOf(refreshed).dimensions.code).toEqual(
      blogOf(measurement).dimensions.code,
    );
  });

  it('gives back the measured states when no file changed', () => {
    const { measurement, map } = sample();
    const files = { 'apps/visual-diff-ui': CONSOLE_FILES, 'apps/manual': MANUAL_FILES };

    const refreshed = refreshRoutes(measurement, files, map);

    expect(statesOf(refreshed, map)).toEqual(statesOf(measurement, map));
    expect(refreshed.gaps).toEqual(measurement.gaps);
  });

  it('drops the routes and the row of an app with no route left', () => {
    const { measurement, map } = sample();

    const refreshed = refreshRoutes(measurement, { 'apps/manual': ['layout.tsx'] }, map);

    const manual = refreshed.workspaces.find((ws) => ws.path === 'apps/manual')!;
    expect(manual.dimensions.visual).not.toHaveProperty('routes');
    const states = statesOf(refreshed, map);
    expect(states.withoutLoading.map((row) => row.app)).not.toContain('manual');
    expect(states.heading).toBe('10 routes without loading');
  });

  it('places a workspace that gains route gaps where the measure step would', () => {
    const { measurement: sampled, map } = sample();
    // The sample lists its gaps by kind; the measure step lists them by
    // workspace, then Code → Visual → Acceptance.
    const order = sampled.workspaces.map((ws) => ws.name);
    const rank = (g: (typeof sampled.gaps)[number]) =>
      order.indexOf(g.workspace) * 3 +
      ['code', 'visual', 'acceptance'].indexOf(g.dimension);
    const measurement = {
      ...sampled,
      gaps: [...sampled.gaps].sort((a, b) => rank(a) - rank(b)),
    };
    const once = refreshRoutes(measurement, { 'apps/manual': ['layout.tsx'] }, map);

    const again = refreshRoutes(once, { 'apps/manual': MANUAL_FILES }, map);

    expect(again.gaps).toEqual(measurement.gaps);
  });

  it('leaves a workspace whose Visual value is not measured untouched', () => {
    const { measurement, map } = sample();
    const storybook = measurement.workspaces.find(
      (ws) => ws.dimensions.visual.state !== 'measured',
    )!;

    const refreshed = refreshRoutes(measurement, { [storybook.path]: BLOG_FILES }, map);

    expect(refreshed).toEqual(measurement);
  });
});
