/**
 * Which routes of each app the acceptance suite opens, from what every scenario
 * wrote as it ran (`packages/e2e-kit/src/route-visits.ts`). Nothing here runs the
 * suite; scripts/route-visits-stage.mjs does.
 *
 * A suite drives several apps, each on an origin of its own, and nothing states
 * which origin is which app's. The scenarios say it: a feature belongs to one app,
 * and the first page a scenario opens is that app's. An origin is the app most
 * scenarios begin on it for. So a scenario that follows a link into another app
 * still counts as a visit to that one.
 *
 * An app no origin is found for is unmeasured, and none of its routes is open: its
 * scenarios may run in a lane that records nothing, which says nothing of its routes.
 */
import { z } from 'zod';

import { type FeatureMap, featureWorkspace } from '../features.ts';
import type { RouteVisits } from '../measurement.ts';
import { routeOf } from './route-urls.ts';
import { onlyRedirects, withoutMissPages } from './router-files.ts';
import { routeStates } from './routes.ts';

export const scenarioVisitsSchema = z.object({
  feature: z.string().min(1),
  visits: z.array(z.url()),
});
export type ScenarioVisits = z.infer<typeof scenarioVisitsSchema>;

/** Each origin's workspace: the one most scenarios begin on it for, none on a draw. */
function appOrigins(
  scenarios: readonly ScenarioVisits[],
  map: FeatureMap,
): Map<string, string> {
  const begun = new Map<string, Map<string, number>>();
  for (const { feature, visits } of scenarios) {
    const [first] = visits;
    const workspace = featureWorkspace(feature, map);
    if (first === undefined || workspace === undefined) continue;
    const { origin } = new URL(first);
    const counts = begun.get(origin) ?? new Map<string, number>();
    begun.set(origin, counts.set(workspace, (counts.get(workspace) ?? 0) + 1));
  }
  return new Map(
    [...begun].flatMap(([origin, counts]) => {
      const [most, next] = [...counts].sort(([, a], [, b]) => b - a);
      return most === undefined || most[1] === next?.[1] ? [] : [[origin, most[0]]];
    }),
  );
}

const PAGE = /(?:^|\/)page\.[jt]sx?$/;

/**
 * The routes, among an App Router app's `files`, no scenario can visit: a catch-all
 * that always answers 404, and a page that always sends its reader to another.
 */
export function unvisitableRoutes(
  files: readonly string[],
  sourceOf: (file: string) => string,
): Set<string> {
  const pages = new Set(
    withoutMissPages(files, sourceOf).filter(
      (file) => !(PAGE.test(file) && onlyRedirects(sourceOf(file))),
    ),
  );
  const others = files.filter((file) => !pages.has(file));
  return new Set(routeStates(others).map(({ route }) => route));
}

/** Whether a route opens with one parameter, as `/[locale]/work` does. */
const isPrefixed = (route: string) => /^\/\[(?![.[])/.test(route);

/**
 * The route that answers a path. One that fits no route may be a page whose first
 * parameter the app fills in without redirecting: `/` answered by `/[locale]`, in the
 * default language.
 */
const answering = (pathname: string, routes: readonly string[]) =>
  routeOf(pathname, routes) ?? routeOf(`/_${pathname}`, routes.filter(isPrefixed));

const UNRECORDED: RouteVisits = {
  state: 'unmeasured',
  reason: 'The suite recorded no scenario of this app',
};

/** Per workspace with routes, which of them some scenario opened and which none did. */
export function routeVisits(
  scenarios: readonly ScenarioVisits[],
  routes: Readonly<Record<string, readonly string[]>>,
  map: FeatureMap,
): Record<string, RouteVisits> {
  const origins = appOrigins(scenarios, map);
  const found = new Set(origins.values());
  const opened = new Set(
    scenarios.flatMap(({ visits }) =>
      visits.flatMap((visit) => {
        const { origin, pathname } = new URL(visit);
        const workspace = origins.get(origin);
        const route =
          workspace === undefined
            ? undefined
            : answering(pathname, routes[workspace] ?? []);
        return route === undefined ? [] : [`${workspace} ${route}`];
      }),
    ),
  );
  return Object.fromEntries(
    Object.entries(routes)
      .filter(([, own]) => own.length > 0)
      .map(([workspace, own]) => {
        if (!found.has(workspace)) return [workspace, UNRECORDED];
        const isOpened = (route: string) => opened.has(`${workspace} ${route}`);
        return [
          workspace,
          {
            state: 'measured',
            visited: own.filter(isOpened),
            unvisited: own.filter((route) => !isOpened(route)),
          },
        ];
      }),
  );
}
