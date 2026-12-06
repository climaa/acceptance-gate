import type { Committed } from '@/lib/committed.ts';
import type { Gap, Workspace } from '@/lib/measurement.ts';

type Measured = Extract<Committed, { state: 'measured' }>;
type Visual = Extract<Workspace['dimensions']['visual'], { state: 'measured' }>;

const tally = (own: number, inherited: number, none: number) => ({
  own,
  inherited,
  none,
});

/** The Pages Router app's routes, none with an error page: `pages/_error` is missing. */
const WEB_ROUTES = [
  '/',
  '/about',
  '/blog',
  '/blog/[slug]',
  '/pricing',
  '/login',
  '/signup',
  '/account',
];

/** The Expo app's screens without an error boundary; `/week` exports its own. */
const MOBILE_ROUTES = ['/', '/availability', '/me'];

/** A copy of `base`, renamed and moved, its Visual value carrying `extra` in place of App Router routes. */
function workspace(base: Workspace, name: string, path: string, extra: Partial<Visual>) {
  const { routes: _app, ...visual } = base.dimensions.visual as Visual;
  return {
    ...base,
    name,
    path,
    dimensions: { ...base.dimensions, visual: { ...visual, ...extra } },
  } satisfies Workspace;
}

const errorGap = (name: string, path: string, route: string): Gap => ({
  id: `route-state-missing:${path}:${route}:error`,
  dimension: 'visual',
  workspace: name,
  kind: 'route-state-missing',
  subject: `${route}:error`,
  title: `${name}: ${route} has no error state`,
});

/**
 * The sample with three apps that are not on the App Router beside its own: `web`,
 * a Next.js Pages Router app with a 404 page and no error page; `mobile`, an Expo
 * Router app whose one screen of four exports its error boundary; and `legacy`, a
 * Vite single-page app. What the Pages Router, Expo Router and SPA cards are drawn
 * from, the same figures as their drawing on `x-census-pages`.
 */
export function withFrameworks(committed: Measured): Measured {
  const { measurement } = committed;
  const base = measurement.workspaces.find(
    (ws) => ws.dimensions.visual.state === 'measured' && ws.dimensions.visual.routes,
  );
  if (!base) throw new Error('the sample measures an App Router app');
  const web = workspace(base, 'web', 'apps/web', {
    pagesRoutes: { total: 8, error: tally(0, 0, 8), notFound: tally(0, 8, 0) },
  });
  const mobile = workspace(base, 'mobile', 'apps/mobile', {
    expoRoutes: { total: 4, error: tally(1, 0, 3), notFound: tally(0, 4, 0) },
  });
  const legacy = workspace(base, 'legacy', 'apps/legacy', { spa: 'vite' });
  return {
    ...committed,
    measurement: {
      ...measurement,
      workspaces: [...measurement.workspaces, web, mobile, legacy],
      gaps: [
        ...measurement.gaps,
        ...WEB_ROUTES.map((r) => errorGap('web', 'apps/web', r)),
        ...MOBILE_ROUTES.map((r) => errorGap('mobile', 'apps/mobile', r)),
      ],
    },
  };
}
