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
 */
import { z } from 'zod';

import { type FeatureMap, featureWorkspace } from '../features.ts';
import type { RouteVisits } from '../measurement.ts';
import { routeOf } from './route-urls.ts';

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

/** Per workspace with routes, which of them some scenario opened and which none did. */
export function routeVisits(
  scenarios: readonly ScenarioVisits[],
  routes: Readonly<Record<string, readonly string[]>>,
  map: FeatureMap,
): Record<string, RouteVisits> {
  const origins = appOrigins(scenarios, map);
  const opened = new Set(
    scenarios.flatMap(({ visits }) =>
      visits.flatMap((visit) => {
        const { origin, pathname } = new URL(visit);
        const workspace = origins.get(origin);
        const route =
          workspace === undefined
            ? undefined
            : routeOf(pathname, routes[workspace] ?? []);
        return route === undefined ? [] : [`${workspace} ${route}`];
      }),
    ),
  );
  return Object.fromEntries(
    Object.entries(routes)
      .filter(([, own]) => own.length > 0)
      .map(([workspace, own]) => {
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
