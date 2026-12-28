/**
 * The counts behind each dimension's headline, read off the workspaces. The
 * headline percentages themselves are the history's latest point, which the
 * measure step wrote; these are the "N of M" a reader checks them against.
 */
import { FEATURE_MAP, type FeatureMap } from './features.ts';
import type { Gap, GapKind, Measurement, Workspace } from './measurement.ts';
import { readRouteState } from './route-gap.ts';

export interface Share {
  part: number;
  whole: number;
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10;
const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);

/** The app each deployed workspace is published as, by workspace path. */
export const appsByPath = (
  map: FeatureMap = FEATURE_MAP,
): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(map.apps).map(([app, path]) => [path, app]));

const measuredCode = (m: Measurement) =>
  m.workspaces.flatMap((ws) =>
    ws.dimensions.code.state === 'measured' ? [ws.dimensions.code] : [],
  );

/** The workspaces whose coverage nothing measures. */
export const unmeasuredCode = (m: Measurement): Workspace[] =>
  m.workspaces.filter((ws) => ws.dimensions.code.state === 'unmeasured');

/** Share of files some test imports, over the measured workspaces, weighted by their lines. */
export function staticReach(m: Measurement): number | null {
  const code = measuredCode(m);
  const lines = sum(code.map((c) => c.lines.total));
  if (lines === 0) return null;
  return oneDecimal(sum(code.map((c) => c.staticReachPct * c.lines.total)) / lines);
}

const visualOf = (m: Measurement) =>
  m.workspaces.flatMap((ws) =>
    ws.dimensions.visual.state === 'measured'
      ? [{ ws, visual: ws.dimensions.visual }]
      : [],
  );

/** Screenshots past the tile-distance line: the tile-mismatch gaps. */
export const farFromTile = (m: Measurement): number =>
  m.gaps.filter((g) => g.kind === 'tile-mismatch').length;

/**
 * Components or screens counted complete: tiled, baselined and, where the
 * measurement says (`matched`), with no story carrying a tile-mismatch gap. A
 * measurement from before `matched` falls back to tiled and baselined.
 */
export const completeOf = (c: { tiled: number; baselined: number; matched?: number }) =>
  c.matched ?? Math.min(c.tiled, c.baselined);

type MeasuredVisual = ReturnType<typeof visualOf>[number]['visual'];

const countOf = (gaps: readonly Gap[], kind: GapKind) =>
  gaps.filter((gap) => gap.kind === kind).length;

/** The kinds that name a route: its subject, or its subject and the state it lacks. */
const ROUTE_KINDS: ReadonlySet<GapKind> = new Set([
  'route-state-missing',
  'metadata-missing',
  'layout-shift',
  'slow-paint',
]);

/** `/set/[label]:loading` → `/set/[label]`; the other kinds' subject is the route. */
const routeOfGap = ({ kind, subject }: Gap) =>
  kind === 'route-state-missing' ? readRouteState(subject).route : subject;

/** `tile-mismatch` names a variant key, `component-incomplete` the story id that ends one. */
const storyOfGap = ({ subject }: Gap) => subject.split('__').at(-1);

/**
 * Components and screen stories complete, of those with a story or a gap for the
 * lack of one. With all of them complete, a story that still has a gap is one no
 * component or screen counts (a file outside every component's folder): one more
 * each. Beside an incomplete one the measurement cannot tell the two apart.
 */
function storyShare(visual: MeasuredVisual, gaps: readonly Gap[]): Share {
  const { components, screens } = visual;
  const part = completeOf(components) + (screens === undefined ? 0 : completeOf(screens));
  const storied = components.storied + (screens?.stories ?? 0);
  const open = new Set(
    gaps
      .filter(({ kind }) => kind === 'component-incomplete' || kind === 'tile-mismatch')
      .map(storyOfGap),
  );
  const loose = part === storied ? open.size : 0;
  return { part, whole: storied + loose + countOf(gaps, 'story-missing') };
}

/** The routes some gap names, each once however many gaps it has. */
const openRoutes = (gaps: readonly Gap[]) =>
  new Set(gaps.filter((gap) => ROUTE_KINDS.has(gap.kind)).map(routeOfGap)).size;

/** Routes no gap names, of every route the workspace's routers read. */
function routeShare(visual: MeasuredVisual, gaps: readonly Gap[]): Share {
  const open = openRoutes(gaps);
  const read = sum(
    [visual.routes, visual.pagesRoutes, visual.expoRoutes].map((r) => r?.total ?? 0),
  );
  // A gap can name a route the router's files do not count: never fewer than those named.
  const whole = Math.max(read, open);
  return { part: whole - open, whole };
}

function boardShare(visual: MeasuredVisual, gaps: readonly Gap[]): Share {
  const whole = visual.boards?.length ?? 0;
  return { part: whole - countOf(gaps, 'board-incomplete'), whole };
}

/** The one thing an app's layouts state for all its routes: `metadataBase`. */
function metadataBaseShare(visual: MeasuredVisual, gaps: readonly Gap[]): Share {
  const whole = visual.pageMetadata === undefined ? 0 : 1;
  return { part: whole - countOf(gaps, 'metadata-base-missing'), whole };
}

const total = (shares: readonly Share[]): Share => ({
  part: sum(shares.map((s) => s.part)),
  whole: sum(shares.map((s) => s.whole)),
});

/**
 * What a Visual gap can name in one workspace. Where Visual is not measured that is
 * its open routes alone: a site can shift with no component to measure.
 */
function unitsOf(ws: Workspace, gaps: readonly Gap[]): Share {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured') return { part: 0, whole: openRoutes(gaps) };
  return total([
    storyShare(visual, gaps),
    routeShare(visual, gaps),
    boardShare(visual, gaps),
    metadataBaseShare(visual, gaps),
  ]);
}

/**
 * Everything a Visual gap can name that has none, of everything one can: stories,
 * components left without one, routes, boards and each app's `metadataBase`. Whole
 * only when the dimension has no gap, which is what its headline says
 * (`visualHeadline`). The gaps are read, not judged again, so what is exempt is
 * decided in `gaps.ts` alone. A new Visual gap kind needs its unit here. Nothing
 * of nothing where no workspace's Visual is measured, whatever gaps its routes have.
 */
export function visualShare(m: Measurement): Share {
  if (visualOf(m).length === 0) return { part: 0, whole: 0 };
  return total(
    m.workspaces.map((ws) => {
      const gaps = m.gaps.filter(
        (gap) => gap.dimension === 'visual' && gap.workspace === ws.name,
      );
      return unitsOf(ws, gaps);
    }),
  );
}

/** Components no story renders, of every component. */
export function unstoriedShare(m: Measurement): Share {
  const comps = visualOf(m).map(({ visual }) => visual.components);
  return {
    part: sum(comps.map((c) => c.total - c.storied)),
    whole: sum(comps.map((c) => c.total)),
  };
}

/** Per workspace with components, its total and how many no story renders. */
export function componentsOf(m: Measurement) {
  return visualOf(m)
    .filter(({ visual }) => visual.components.total > 0)
    .map(({ ws, visual }) => ({
      ws,
      total: visual.components.total,
      unstoried: visual.components.total - visual.components.storied,
    }));
}

/** Deployed apps a scenario visits, of the deployed apps measured. */
export function appShare(m: Measurement, map: FeatureMap = FEATURE_MAP): Share {
  const appOf = appsByPath(map);
  const apps = m.workspaces.filter(
    (ws) => appOf[ws.path] !== undefined && ws.dimensions.acceptance.state === 'measured',
  );
  const visited = apps.filter(
    (ws) =>
      ws.dimensions.acceptance.state === 'measured' &&
      ws.dimensions.acceptance.scenarios > 0,
  );
  return { part: visited.length, whole: apps.length };
}

/** Scopes with no function over the complexity ceiling, of the scopes Health measures. */
export function scopeShare(m: Measurement): Share {
  const scopes = measuredHealth(m);
  return { part: scopes.filter((h) => h.overCeiling === 0).length, whole: scopes.length };
}

const measuredHealth = (m: Measurement) =>
  m.workspaces.flatMap((ws) =>
    ws.dimensions.health.state === 'measured' ? [ws.dimensions.health] : [],
  );

/**
 * The functions over the cognitive ceiling of 20, across the measured workspaces:
 * the Health headline where no score was measured, as in a Python-only repository.
 */
export const overCeilingOf = (m: Measurement): number =>
  sum(measuredHealth(m).map((h) => h.overCeiling));

/** Each route state across the measured apps: own, inherited and none, summed. */
export function routeStates(m: Measurement, map: FeatureMap = FEATURE_MAP) {
  const appOf = appsByPath(map);
  const routes = visualOf(m).flatMap(({ ws, visual }) =>
    visual.routes === undefined ? [] : [{ ws, routes: visual.routes }],
  );
  const total = (key: 'loading' | 'error' | 'notFound') => ({
    own: sum(routes.map((r) => r.routes[key].own)),
    inherited: sum(routes.map((r) => r.routes[key].inherited)),
    none: sum(routes.map((r) => r.routes[key].none)),
  });
  return {
    total: sum(routes.map((r) => r.routes.total)),
    apps: routes.map((r) => appOf[r.ws.path] ?? r.ws.name),
    loading: total('loading'),
    error: total('error'),
    notFound: total('notFound'),
  };
}
