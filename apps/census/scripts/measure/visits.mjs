// Which routes of each deployed app the acceptance suite opens.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { unvisitableRoutes } from '../../lib/collect/route-visits.ts';
import { routerFiles } from '../../lib/collect/router-files.ts';
import { routeVisitsStage } from '../route-visits-stage.mjs';
import { log } from './io.mjs';
import { screenStatesOf } from './visual.mjs';
import { isPython } from './workspaces.mjs';

/** Which routes of each deployed app the acceptance suite opens (scripts/route-visits-stage.mjs). */
export function suiteVisits(ctx, list) {
  if (ctx.config.visits === undefined) return {};
  const deployed = new Set(Object.values(ctx.config.apps));
  const routes = Object.fromEntries(
    list
      .filter((ws) => deployed.has(ws.path) && !isPython(ws))
      .map((ws) => {
        const { at, files } = routerFiles(ctx.tracked(ws.path), ws.path, 'app');
        const read = (file) => readFileSync(join(ctx.root, at, file), 'utf8');
        const unvisitable = unvisitableRoutes(files, read);
        const own = screenStatesOf(ctx, ws).routes.map(({ route }) => route);
        return [ws.path, own.filter((route) => !unvisitable.has(route))];
      }),
  );
  return routeVisitsStage({ root: ctx.root, config: ctx.config, routes, log });
}
