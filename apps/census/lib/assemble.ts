/**
 * The small decisions between collecting and writing: which category a workspace
 * is in, what one history point says, how a new point joins the history, and the
 * gap tally the measure step prints.
 */
import { FEATURE_MAP, type FeatureMap } from './features.ts';
import {
  GAP_KINDS,
  type Category,
  type Gap,
  type GapKind,
  type History,
  type HistoryPoint,
  type Measurement,
} from './measurement.ts';
import { type Share, visualShare } from './figures.ts';
import { gapId } from './gaps.ts';
import { layoutShiftOf, shiftVerdict } from './layout-shift.ts';

/** Code fallow and the gate measure by path, never a package: named by the path and a slash. */
export const PSEUDO_WORKSPACES = [
  { name: 'scripts/', path: 'scripts' },
  { name: '.sandcastle/', path: '.sandcastle' },
  {
    name: '.claude/skills/pixel-perfect-session/',
    path: '.claude/skills/pixel-perfect-session',
  },
] as const;

export function categoryOf(path: string): Category {
  if (path.startsWith('packages/')) return 'packages';
  if (path.startsWith('apps/')) return 'apps';
  return 'scripts';
}

const percent = (part: number, whole: number) => Math.round((part / whole) * 1000) / 10;

/**
 * A Visual share as the percent its bars draw, or `null` with nothing to count. 100
 * says no gap is left, so a share that only rounds to it stays under.
 */
export function visualPercent({ part, whole }: Share): number | null {
  if (whole === 0) return null;
  return part === whole ? 100 : Math.min(99.9, percent(part, whole));
}

/**
 * Visual's headline: the share of what a Visual gap can name that has none
 * (`visualShare`), so the bar, its detail line and the metrics row read one count.
 */
export function visualHeadline(measurement: Measurement): number | null {
  return visualPercent(visualShare(measurement));
}

/** Code's headline: the share of lines a test covers, over the measured workspaces. */
export function codeHeadline(measurement: Measurement): number | null {
  let covered = 0;
  let total = 0;
  for (const ws of measurement.workspaces) {
    const code = ws.dimensions.code;
    if (code.state !== 'measured') continue;
    covered += code.lines.covered;
    total += code.lines.total;
  }
  return total === 0 ? null : percent(covered, total);
}

/** Acceptance's headline: the share of deployed apps at least one scenario visits. */
export function acceptanceHeadline(
  measurement: Measurement,
  map: FeatureMap,
): number | null {
  const apps = new Set<string>(Object.values(map.apps));
  const values = measurement.workspaces
    .filter((ws) => apps.has(ws.path))
    .map((ws) => ws.dimensions.acceptance)
    .filter((value) => value.state === 'measured');
  return values.length === 0
    ? null
    : percent(values.filter((v) => v.scenarios > 0).length, values.length);
}

/** The entries whose value is not `undefined`: an optional field absent, never written as such. */
const defined = <T extends object>(fields: T) =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };

/**
 * What the measurement adds to the history; the rest the caller measured beside
 * it. A Python-only repository has no fallow score, duplication or CRAP: its
 * point leaves them out and its Health headline is `null`.
 */
export function historyPoint(
  measurement: Measurement,
  extra: { dupPct?: number; overCeiling: number },
  map: FeatureMap = FEATURE_MAP,
): HistoryPoint {
  const { health } = measurement;
  return {
    commit: measurement.commit,
    measuredAt: measurement.measuredAt,
    dimensions: {
      code: codeHeadline(measurement),
      visual: visualHeadline(measurement),
      acceptance: acceptanceHeadline(measurement, map),
      health: health.score ?? null,
    },
    fallow: {
      ...defined({
        score: health.score,
        grade: health.grade,
        dupPct: extra.dupPct,
        crapOver: health.crapOver30,
      }),
      overCeiling: extra.overCeiling,
      deadFiles: health.dead.files,
    },
  };
}

/** The history with this point: appended, or replacing the point a re-measured commit had. */
export function withPoint(history: History | undefined, point: HistoryPoint): History {
  const points = (history?.points ?? []).filter((p) => p.commit !== point.commit);
  return { schema: 1, points: [...points, point] };
}

export function gapCounts(gaps: readonly Gap[]): Record<GapKind, number> {
  const counts = Object.fromEntries(GAP_KINDS.map((kind) => [kind, 0])) as Record<
    GapKind,
    number
  >;
  for (const gap of gaps) counts[gap.kind] += 1;
  return counts;
}

/** The gap ids a new measurement opens and closes against the committed one. */
export function gapDiff(before: readonly Gap[] | undefined, after: readonly Gap[]) {
  const was = new Set((before ?? []).map((g) => g.id));
  const is = new Set(after.map((g) => g.id));
  return {
    opened: [...is].filter((id) => !was.has(id)),
    closed: [...was].filter((id) => !is.has(id)),
  };
}

/** The `layout-shift` gap ids of the routes with an address not confirmed. */
const unconfirmedGaps = (workspaces: Measurement['workspaces']) =>
  workspaces.flatMap((ws) => {
    const shift = layoutShiftOf(ws);
    if (shift === undefined) return [];
    return shiftVerdict(shift)
      .routes.filter((r) => r.unconfirmed.length > 0)
      .map((r) => gapId('layout-shift', ws.path, r.route));
  });

/**
 * What a new measurement does to the gaps of the previous one. A `layout-shift` gap
 * that is no longer listed is closed only when every address of its route was
 * settled: while one is not confirmed, or once its app is not measured at all, it
 * is said to be that. One that was not confirmed is closed the run it is settled.
 */
export function measurementDiff(before: Measurement | undefined, after: Measurement) {
  const { opened, closed } = gapDiff(before?.gaps, after.gaps);
  const waited = unconfirmedGaps(before?.workspaces ?? []);
  const open = new Set(after.gaps.map((g) => g.id));
  const waiting = new Set(unconfirmedGaps(after.workspaces));
  const gone = [...new Set([...closed, ...waited])].filter((id) => !open.has(id));
  const unmeasured = after.workspaces
    .filter((ws) => layoutShiftOf(ws) === undefined)
    .map((ws) => `${gapId('layout-shift', ws.path)}:`);
  const fate = (id: string) => {
    if (waiting.has(id)) return 'notConfirmed';
    return unmeasured.some((prefix) => id.startsWith(prefix)) ? 'notMeasured' : 'closed';
  };
  const those = (name: ReturnType<typeof fate>) => gone.filter((id) => fate(id) === name);
  return {
    opened,
    closed: those('closed'),
    notConfirmed: those('notConfirmed'),
    notMeasured: those('notMeasured'),
  };
}
