/**
 * The check both committed files pass before the measure step writes either, and
 * again when the app builds from them. It returns every problem it finds, each as
 * `<path>: <what is wrong>`, so one run lists all of them; an empty list is valid.
 *
 * Shape first (`measurement.ts`). Only a file of the right shape goes on to the
 * rules that relate one field to another, since those rules read fields the shape
 * check vouches for.
 */
import type { z } from 'zod';

import {
  FEATURE_MAP,
  featureName,
  featureWorkspace,
  type FeatureMap,
} from './features.ts';
import { layoutShiftOf, shiftVerdict } from './layout-shift.ts';
import { paintVerdict } from './paint.ts';
import {
  AUDIT_GAP_KINDS,
  type GapKind,
  historySchema,
  measurementSchema,
  type History,
  type LayoutShift,
  type Measurement,
  type ShiftSide,
  type Workspace,
} from './measurement.ts';
import { openUnvisited } from './route-visits.ts';

type Lines = { covered: number; total: number; pct: number };

function shapeProblems(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
}

/** What `pct` must be: one decimal, and 100 for a file with nothing to cover, as v8's summary says. */
function expectedPct({ covered, total }: Lines): number {
  return total === 0 ? 100 : Math.round((covered / total) * 1000) / 10;
}

function lineProblems(where: string, lines: Lines): string[] {
  const problems: string[] = [];
  if (lines.covered > lines.total) {
    problems.push(`${where}: covered ${lines.covered} > total ${lines.total}`);
  }
  const pct = expectedPct(lines);
  if (lines.pct !== pct) {
    problems.push(
      `${where}.pct: ${lines.pct}, but ${lines.covered}/${lines.total} is ${pct}`,
    );
  }
  return problems;
}

/** `testedAsProcess` explains zero covered lines, so it is refused on a file with any. */
function processProblems(
  where: string,
  file: { lines: Lines; testedAsProcess?: true },
): string[] {
  if (!file.testedAsProcess || file.lines.covered === 0) return [];
  return [
    `${where}.testedAsProcess: ${file.lines.covered} lines are covered, so it is not tested only as a process`,
  ];
}

function codeProblems(measurement: Measurement): string[] {
  return measurement.workspaces.flatMap((ws, w) => {
    const code = ws.dimensions.code;
    if (code.state !== 'measured') return [];
    const where = `workspaces.${w}.dimensions.code`;
    return [
      ...lineProblems(`${where}.lines`, code.lines),
      ...code.files.flatMap((file, f) => [
        ...lineProblems(`${where}.files.${f}.lines`, file.lines),
        ...processProblems(`${where}.files.${f}`, file),
      ]),
    ];
  });
}

function featureProblems(measurement: Measurement, map: FeatureMap): string[] {
  return measurement.workspaces.flatMap((ws, w) => {
    const acceptance = ws.dimensions.acceptance;
    if (acceptance.state !== 'measured') return [];
    return acceptance.features.flatMap((feature, f) => {
      const where = `workspaces.${w}.dimensions.acceptance.features.${f}`;
      const visits = featureWorkspace(featureName(feature), map);
      if (visits === undefined) return [`${where}: ${feature} is not in the feature map`];
      if (visits !== ws.path)
        return [`${where}: ${feature} visits ${visits}, not ${ws.path}`];
      return [];
    });
  });
}

/** A value and the paths that name it: `at` in full, `item` without its last key. */
interface Named {
  at: string;
  item: string;
  value: string;
}

/** `<path>: duplicate of <first> (<value>)` for each repeat of a value, first one kept. */
function repeats(entries: readonly Named[]): string[] {
  const first = new Map<string, string>();
  return entries.flatMap(({ at, item, value }) => {
    const seen = first.get(value);
    if (seen !== undefined) return [`${at}: duplicate of ${seen} (${value})`];
    first.set(value, item);
    return [];
  });
}

/** The repeats of `key` in a list at `path`: `gaps`, by `id`. */
const duplicates = <K extends string>(
  items: readonly Record<K, string>[],
  key: K,
  path: string,
) =>
  repeats(
    items.map((item, index) => ({
      at: `${path}.${index}.${key}`,
      item: `${path}.${index}`,
      value: item[key],
    })),
  );

function gapProblems(measurement: Measurement): string[] {
  const names = new Set(measurement.workspaces.map((ws) => ws.name));
  const unknown = measurement.gaps.flatMap((gap, g) =>
    names.has(gap.workspace)
      ? []
      : [`gaps.${g}.workspace: no workspace is named ${gap.workspace}`],
  );
  return [...duplicates(measurement.gaps, 'id', 'gaps'), ...unknown];
}

/** Which sides ran, given what is unreleased: local runs exactly when something may be. */
function sideProblems(where: string, { production, local }: LayoutShift): string[] {
  if (production === undefined)
    return local === undefined
      ? [`${where}: neither production nor local, so nothing was measured`]
      : [];
  const { state } = production.unreleased;
  if (state === 'none' && local !== undefined)
    return [`${where}.local: nothing is unreleased, so local does not run`];
  if (state !== 'none' && local === undefined)
    return [`${where}.local: missing, and unreleased is ${state}`];
  return [];
}

/** Every address a side records, and the path that names it. */
function addressesOf(where: string, side: ShiftSide | undefined) {
  if (side?.state !== 'measured') return [];
  return [
    ...side.routes.flatMap((route, r) =>
      route.state === 'asked'
        ? route.urls.map((read, u) => ({
            ...read,
            item: `${where}.routes.${r}.urls.${u}`,
          }))
        : [],
    ),
    ...side.unmatched.map((read, u) => ({ ...read, item: `${where}.unmatched.${u}` })),
  ];
}

/** Where an address is said to be absent and cannot be. */
function absentProblems(where: string, { production, local }: LayoutShift): string[] {
  const absentOn = (at: string, side: ShiftSide | undefined) =>
    addressesOf(`${where}.${at}`, side).filter((read) => read.state === 'absent');
  const live = absentOn('production.result', production?.result);
  const here = absentOn('local', local);
  if (production === undefined)
    return here.map(
      ({ item, url }) => `${item}: ${url} is absent, and there is no production`,
    );
  const { state } = production.unreleased;
  if (state === 'unknown')
    return live.map(
      ({ item, url }) =>
        `${item}: ${url} is absent, and the published commit is not known`,
    );
  // With nothing unreleased the two sides are one code, so absent from it is absent from both.
  const gone = new Set(here.map(({ url }) => url));
  return live
    .filter(({ url }) => state === 'none' || gone.has(url))
    .map(({ item, url }) => `${item}: ${url} is absent from both sides`);
}

/** A route, or an address, a side records twice. */
function repeatedOn(where: string, side: ShiftSide | undefined): string[] {
  if (side?.state !== 'measured') return [];
  return [
    ...duplicates(side.routes, 'route', `${where}.routes`),
    ...repeats(
      addressesOf(where, side).map(({ item, url }) => ({
        at: `${item}.url`,
        item,
        value: url,
      })),
    ),
  ];
}

/** An `unconfirmed` address that is settled: the side that confirms it did, or its gap is open. */
function unconfirmedProblems(where: string, shift: LayoutShift): string[] {
  const confirming = shift.production ? shift.production.result : shift.local;
  const states = new Map(addressesOf(where, confirming).map((r) => [r.url, r.state]));
  const open = new Set(
    shiftVerdict(shift).routes.flatMap((r) => r.open.map(({ url }) => url)),
  );
  return shift.unconfirmed.flatMap(({ url }, u) => {
    const at = `${where}.unconfirmed.${u}`;
    const state = states.get(url) ?? 'unmeasured';
    if (state !== 'unmeasured')
      return [`${at}: ${url} is ${state} on the side that confirms it`];
    return open.has(url) ? [`${at}: the gap of ${url} is open`] : [];
  });
}

/** Every rule that relates one part of a recorded layout shift to another. */
function shiftProblems(measurement: Measurement): string[] {
  return measurement.workspaces.flatMap((ws, w) => {
    const shift = layoutShiftOf(ws);
    if (shift === undefined) return [];
    const where = `workspaces.${w}.dimensions.visual.layoutShift`;
    return [
      ...sideProblems(where, shift),
      ...absentProblems(where, shift),
      ...repeatedOn(`${where}.production.result`, shift.production?.result),
      ...repeatedOn(`${where}.local`, shift.local),
      ...unconfirmedProblems(where, shift),
    ];
  });
}

/** What a kind of gap is held to: the routes it must be filed for, and how its problems read. */
interface RouteGapRule {
  kind: GapKind;
  /** The routes of a workspace that are open. */
  open: (ws: Workspace) => string[];
  /** Where in a workspace's dimensions the figure is. */
  at: string;
  unfiled: string;
  unfounded: (route: string) => string;
}

/** A kind's gaps against the routes that are open: one each, and no other. */
function routeGapProblems(measurement: Measurement, rule: RouteGapRule): string[] {
  const filed = new Set(
    measurement.gaps
      .filter((gap) => gap.kind === rule.kind)
      .map((gap) => `${gap.workspace} ${gap.subject}`),
  );
  const open = new Set<string>();
  const unfiled = measurement.workspaces.flatMap((ws, w) =>
    rule.open(ws).flatMap((route) => {
      open.add(`${ws.name} ${route}`);
      return filed.has(`${ws.name} ${route}`)
        ? []
        : [
            `workspaces.${w}.dimensions.${rule.at}: ${route} ${rule.unfiled} and has no ${rule.kind} gap`,
          ];
    }),
  );
  const unfounded = measurement.gaps.flatMap((gap, g) =>
    gap.kind !== rule.kind || open.has(`${gap.workspace} ${gap.subject}`)
      ? []
      : [`gaps.${g}: ${rule.unfounded(gap.subject)} in ${gap.workspace}`],
  );
  return [...unfiled, ...unfounded];
}

const openRoutes = (routes: readonly { route: string; gap: boolean }[]) =>
  routes.filter(({ gap }) => gap).map(({ route }) => route);

const SHIFT_GAPS: RouteGapRule = {
  kind: 'layout-shift',
  open: (ws) => {
    const shift = layoutShiftOf(ws);
    return shift === undefined ? [] : openRoutes(shiftVerdict(shift).routes);
  },
  at: 'visual.layoutShift',
  unfiled: 'is over the line',
  unfounded: (route) => `no address of ${route} is over the line`,
};

const PAINT_GAPS: RouteGapRule = {
  kind: 'slow-paint',
  open: (ws) => openRoutes(paintVerdict(ws)),
  at: 'visual.layoutShift',
  unfiled: 'paints its largest element past the line',
  unfounded: (route) => `no address of ${route} paints its largest element past the line`,
};

const visitGaps = (map: FeatureMap): RouteGapRule => ({
  kind: 'route-unvisited',
  open: (ws) => openUnvisited(ws, map),
  at: 'acceptance.routes',
  unfiled: 'is opened by no scenario',
  unfounded: (route) => `${route} is not a route no scenario opens`,
});

const AUDIT_ONLY = ' is filed only in an audit, and the measurement has no level';
const isAuditKind = (kind: string) =>
  (AUDIT_GAP_KINDS as readonly string[]).includes(kind);

/** Outside an audit, Health is shown and never filed, and no audit kind is either. */
function auditGapProblems(measurement: Measurement): string[] {
  if (measurement.level !== undefined) return [];
  return measurement.gaps.flatMap((gap, g) => {
    if (isAuditKind(gap.kind)) return [`gaps.${g}.kind: ${gap.kind}${AUDIT_ONLY}`];
    if (gap.dimension === 'health') return [`gaps.${g}.dimension: health${AUDIT_ONLY}`];
    return [];
  });
}

/**
 * Every problem with a would-be `measurement.json`; empty when it is valid. `map`
 * is the feature map of the repository it measures: this one's unless given.
 */
export function validateMeasurement(
  value: unknown,
  map: FeatureMap = FEATURE_MAP,
): string[] {
  const parsed = measurementSchema.safeParse(value);
  if (!parsed.success) return shapeProblems(parsed.error);
  return [
    ...codeProblems(parsed.data),
    ...featureProblems(parsed.data, map),
    ...gapProblems(parsed.data),
    ...shiftProblems(parsed.data),
    ...routeGapProblems(parsed.data, SHIFT_GAPS),
    ...routeGapProblems(parsed.data, PAINT_GAPS),
    ...routeGapProblems(parsed.data, visitGaps(map)),
    ...auditGapProblems(parsed.data),
  ];
}

function orderProblems(history: History): string[] {
  return history.points.flatMap((point, index) => {
    const previous = history.points[index - 1];
    if (
      previous === undefined ||
      Date.parse(point.measuredAt) >= Date.parse(previous.measuredAt)
    ) {
      return [];
    }
    return [
      `points.${index}.measuredAt: ${point.measuredAt} is before points.${index - 1} (${previous.measuredAt})`,
    ];
  });
}

/** Every problem with a would-be `history.json`; empty when it is valid. */
export function validateHistory(value: unknown): string[] {
  const parsed = historySchema.safeParse(value);
  if (!parsed.success) return shapeProblems(parsed.error);
  return [
    ...orderProblems(parsed.data),
    ...duplicates(parsed.data.points, 'commit', 'points'),
  ];
}
