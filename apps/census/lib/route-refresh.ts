/**
 * The measurement with its route states read again from fresh file lists, for
 * the Screen states card of a local console (`app/api/route-states`). Pure: the
 * files come in, a measurement goes out, and nothing is written back — the
 * result names no commit of its own, so it only ever feeds `statesOf`.
 *
 * Only what the file list decides moves: each listed workspace's Visual
 * `routes`, and its `route-state-missing` gaps, built by `deriveGaps` as the
 * measure step builds them. Every other value and gap is the measured one.
 */
import { routeStates, routeSummary } from './collect/routes.ts';
import type { FeatureMap } from './features.ts';
import { deriveGaps } from './gaps.ts';
import type { Gap, Measurement, Workspace } from './measurement.ts';
import type { Overview } from './overview.ts';

/** Per workspace path, every file under `<path>/app/`, relative to it. */
export type AppFiles = Readonly<Record<string, readonly string[]>>;

/** What `POST /api/route-states` answers: the card's states read again, or why not. */
export type RouteStatesResponse =
  { commit: string; readAt: string; states: Overview['states'] } | { error: string };

const ROUTE_GAP = 'route-state-missing';

type Refreshed = { ws: Workspace; gaps: Gap[] };

function refreshed(ws: Workspace, files: readonly string[], map: FeatureMap): Refreshed {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured') return { ws, gaps: [] };
  const routes = routeStates(files);
  const { routes: _measured, ...rest } = visual;
  const next: Workspace = {
    ...ws,
    dimensions: {
      ...ws.dimensions,
      visual: routes.length === 0 ? rest : { ...rest, routes: routeSummary(routes) },
    },
  };
  const subjects = { [ws.path]: { incomplete: [], unstoried: [], routes } };
  const gaps = deriveGaps([next], subjects, map).filter((g) => g.kind === ROUTE_GAP);
  return { ws: next, gaps };
}

const isRouteGapOf = (ws: Workspace) => (g: Gap) =>
  g.kind === ROUTE_GAP && g.workspace === ws.name;

/**
 * Where a workspace's fresh route gaps go: where its measured ones stood, or,
 * when it had none, before the first gap of a later workspace or of its own
 * Acceptance dimension — the measure step's order (workspace, then Code →
 * Visual → Acceptance).
 */
function slotOf(gaps: readonly Gap[], ws: Workspace, order: ReadonlyMap<string, number>) {
  const measured = gaps.findIndex(isRouteGapOf(ws));
  if (measured !== -1) return measured;
  const own = order.get(ws.name) ?? -1;
  const at = gaps.findIndex((g) => {
    const index = order.get(g.workspace) ?? -1;
    return index > own || (index === own && g.dimension === 'acceptance');
  });
  return at === -1 ? gaps.length : at;
}

function splice(
  gaps: readonly Gap[],
  { ws, gaps: fresh }: Refreshed,
  order: ReadonlyMap<string, number>,
): Gap[] {
  const at = slotOf(gaps, ws, order);
  const isOld = isRouteGapOf(ws);
  const kept = gaps.filter((g) => !isOld(g));
  return [...kept.slice(0, at), ...fresh, ...kept.slice(at)];
}

/**
 * Only an App Router read can be refreshed from `app/` alone: a workspace whose
 * routes another collector read (Pages Router, Expo Router) keeps its measured
 * states, or its other router's gaps would be dropped with the App Router's.
 */
function refreshable(ws: Workspace): boolean {
  const visual = ws.dimensions.visual;
  return (
    visual.state === 'measured' &&
    visual.pagesRoutes === undefined &&
    visual.expoRoutes === undefined
  );
}

/** `m` with the route states of each workspace in `files` read from its list. */
export function refreshRoutes(
  m: Measurement,
  files: AppFiles,
  map: FeatureMap,
): Measurement {
  const order = new Map(m.workspaces.map((ws, index) => [ws.name, index]));
  let gaps = m.gaps;
  const workspaces = m.workspaces.map((ws) => {
    const list = files[ws.path];
    if (list === undefined || !refreshable(ws)) return ws;
    const next = refreshed(ws, list, map);
    gaps = splice(gaps, next, order);
    return next.ws;
  });
  return { ...m, workspaces, gaps };
}
