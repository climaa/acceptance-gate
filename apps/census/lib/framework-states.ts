/**
 * The Screen states cards beyond the App Router's: one per framework the
 * measurement read with another collector (Pages Router, Expo Router), and one
 * for the single-page apps it could not read. A framework no workspace serves
 * has no card, so a repository of Next.js App Router apps alone gets none.
 */
import type { Framework } from '@gate/ui';

import { FEATURE_MAP, type FeatureMap } from './features.ts';
import { appsByPath } from './figures.ts';
import { errorPrompt, listed } from './gap-prompt.ts';
import type { Measurement, Workspace } from './measurement.ts';

type Visual = Extract<Workspace['dimensions']['visual'], { state: 'measured' }>;
type Tally = { own: number; inherited: number; none: number };
type Router = 'next-pages' | 'expo-router';

export interface FrameworkStatesView {
  framework: Router | 'spa';
  title: string;
  mark: Framework;
  caption: string;
  /** Empty for a single-page app: nothing was read. */
  pies: { name: string; own: number; inherited: number; none: number }[];
  heading: string;
  withoutError: { app: string; path: string; routes: string[]; prompt: string }[];
}

const ROUTERS: readonly {
  router: Router;
  key: 'pagesRoutes' | 'expoRoutes';
  title: string;
  mark: Framework;
  caption: (total: number, apps: string) => string;
}[] = [
  {
    router: 'next-pages',
    key: 'pagesRoutes',
    title: 'Screen states · Next.js Pages',
    mark: 'next',
    caption: (total, apps) =>
      `Next.js Pages Router files across ${total} routes in ${apps}. A route takes pages/404 and pages/_error from the root; it never has its own.`,
  },
  {
    router: 'expo-router',
    key: 'expoRoutes',
    title: 'Screen states · Expo Router',
    mark: 'expo',
    caption: (total, apps) =>
      `Expo Router files across ${total} routes in ${apps}. Expo Router has no loading file, so only error and not-found are measured.`,
  },
];

const SPA_BUILD: Readonly<Record<'vite' | 'cra', string>> = {
  vite: 'Vite',
  cra: 'Create React App',
};

const measured = (m: Measurement) =>
  m.workspaces.flatMap((ws) =>
    ws.dimensions.visual.state === 'measured'
      ? [{ ws, visual: ws.dimensions.visual }]
      : [],
  );

const add = (a: Tally, b: Tally): Tally => ({
  own: a.own + b.own,
  inherited: a.inherited + b.inherited,
  none: a.none + b.none,
});
const ZERO: Tally = { own: 0, inherited: 0, none: 0 };

/** Each app's routes without an error boundary, from its gaps. */
function rowsWithoutError(
  m: Measurement,
  router: Router,
  members: readonly Workspace[],
  appOf: (ws: Workspace) => string,
) {
  return members.flatMap((ws) => {
    const routes = m.gaps
      .filter((g) => g.kind === 'route-state-missing' && g.workspace === ws.name)
      .filter((g) => g.subject.endsWith(':error'))
      .map((g) => g.subject.slice(0, -':error'.length));
    return routes.length === 0
      ? []
      : [
          {
            app: appOf(ws),
            path: ws.path,
            routes,
            prompt: errorPrompt(router, ws.path, routes),
          },
        ];
  });
}

function routerCard(
  m: Measurement,
  spec: (typeof ROUTERS)[number],
  appOf: (ws: Workspace) => string,
): FrameworkStatesView[] {
  const members = measured(m).flatMap(({ ws, visual }) => {
    const counts: Visual['pagesRoutes'] = visual[spec.key];
    return counts === undefined ? [] : [{ ws, counts }];
  });
  if (members.length === 0) return [];
  const total = members.reduce((n, { counts }) => n + counts.total, 0);
  const error = members.reduce((t, { counts }) => add(t, counts.error), ZERO);
  const notFound = members.reduce((t, { counts }) => add(t, counts.notFound), ZERO);
  return [
    {
      framework: spec.router,
      title: spec.title,
      mark: spec.mark,
      caption: spec.caption(total, listed(members.map(({ ws }) => appOf(ws)))),
      pies: [
        { name: 'error', ...error },
        { name: 'not-found', ...notFound },
      ],
      heading: `${error.none} routes without error`,
      withoutError: rowsWithoutError(
        m,
        spec.router,
        members.map(({ ws }) => ws),
        appOf,
      ),
    },
  ];
}

function spaCaption(apps: readonly { name: string; build: 'vite' | 'cra' }[]): string {
  const [only] = apps;
  const lead =
    apps.length === 1 && only !== undefined
      ? `${only.name} is a ${SPA_BUILD[only.build]} single-page app. It declares its screens`
      : `${listed(apps.map((a) => a.name))} are single-page apps. They declare their screens`;
  return `${lead} in code, not in files, so census does not measure their states.`;
}

function spaCard(
  m: Measurement,
  appOf: (ws: Workspace) => string,
): FrameworkStatesView[] {
  const apps = measured(m).flatMap(({ ws, visual }) =>
    visual.spa === undefined ? [] : [{ name: appOf(ws), build: visual.spa }],
  );
  if (apps.length === 0) return [];
  return [
    {
      framework: 'spa',
      title: 'Screen states · SPA',
      mark: 'react',
      caption: spaCaption(apps),
      pies: [],
      heading: '',
      withoutError: [],
    },
  ];
}

/** The Pages Router, Expo Router and SPA cards, in that order, each only where measured. */
export function frameworkStatesOf(
  m: Measurement,
  map: FeatureMap = FEATURE_MAP,
): FrameworkStatesView[] {
  const apps = appsByPath(map);
  const appOf = (ws: Workspace) => apps[ws.path] ?? ws.name;
  return [...ROUTERS.flatMap((spec) => routerCard(m, spec, appOf)), ...spaCard(m, appOf)];
}

/**
 * Whether the App Router's card is drawn. A repository that serves another
 * framework and no App Router route has no Next.js card; one with no framework
 * card at all keeps it, empty, saying no Next.js route is measured.
 */
export function showsNextStates(
  states: { pies: readonly { own: number; inherited: number; none: number }[] },
  others: readonly unknown[],
): boolean {
  const routes = states.pies.some((p) => p.own + p.inherited + p.none > 0);
  return routes || others.length === 0;
}
