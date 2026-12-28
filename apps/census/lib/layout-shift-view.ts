/**
 * The Layout shift card of `/[workspace]`, as plain data: every word it shows is
 * decided here, from what `layout-shift.ts` makes of the recorded readings and
 * from the lines of code that may shift the page. The component only draws it.
 *
 * One row per route, shown by the address `layout-shift.ts` picks for it. The side
 * that decides gives the figure; the other is a note.
 */
import { gapHash } from './filter.ts';
import { fold, SHOWN } from './fold.ts';
import {
  bandOf,
  GOOD,
  layoutShiftOf,
  NEEDS_WORK,
  PAINT_GOOD,
  PAINT_NEEDS_WORK,
  type Reads,
  type RouteVerdict,
  shiftVerdict,
  type SideName,
  type UrlVerdict,
  worseOf,
} from './layout-shift.ts';
import { mayShiftOf } from './layout-shift-view/may-shift.ts';
import { paintRow, readsPaints } from './layout-shift-view/paint.ts';
import { BAND, shortSelector } from './layout-shift-view/shared.ts';
import type {
  LayoutShiftView,
  ShiftBadge,
  ShiftFigures,
  ShiftReadings,
  ShiftRow,
} from './layout-shift-view/types.ts';
import type {
  Gap,
  LayoutShift,
  Measurement,
  ShiftSide,
  Workspace,
} from './measurement.ts';
import { paintVerdict, type RoutePaint } from './paint.ts';
import { capitalized, counted } from './words.ts';

export type {
  LayoutShiftView,
  MayShiftLine,
  MayShiftView,
  PaintFigures,
  PaintRow,
  ShiftBadge,
  ShiftFigures,
  ShiftReadings,
  ShiftRow,
  ShiftTone,
} from './layout-shift-view/types.ts';

const figure = (value: number) => value.toFixed(3);

/* ── One route ───────────────────────────────────────────────────────── */

const LAST_TIME = `over ${GOOD} last time`;

const REMOVED: ShiftBadge = { label: 'removed', tone: 'neutral' };
const NOT_CONFIRMED: ShiftBadge = { label: 'not confirmed', tone: 'warning' };

const sideOf = (shift: LayoutShift, side: SideName): ShiftSide | undefined =>
  side === 'production' ? shift.production?.result : shift.local;

/** A side that failed as a whole says so once, in the card's head, and not on every row. */
const failedWhole = (shift: LayoutShift, side: SideName) =>
  sideOf(shift, side)?.state === 'unmeasured';

/** `production has no such route`, or only no such URL where it has others of the route. */
function lacks(shift: LayoutShift, side: SideName, route: string): string {
  const read = sideOf(shift, side);
  const known =
    read?.state === 'measured' &&
    read.routes.some(
      (r) =>
        r.route === route &&
        (r.state === 'not-asked' || r.urls.some((url) => url.state !== 'absent')),
    );
  const who = side === 'local' ? 'this code' : 'production';
  return `${who} has no such ${known ? 'URL' : 'route'}`;
}

/** `production 0.447`: the other side's figure, on its own worse viewport. */
const otherFigure = ({ other }: UrlVerdict) =>
  other && `${other.side} ${figure(worseOf(other.read).value)}`;

/** Why the other side adds no figure, when it was asked and this row is what says it. */
function missing(verdict: UrlVerdict, shift: LayoutShift): string | undefined {
  if (verdict.note === 'not-in-this-code') return 'not in this code';
  const [lost] = verdict.reasons.filter(({ side }) => !failedWhole(shift, side));
  return lost && `${lost.side} not measured, ${lost.reason}`;
}

/** `Production answered 503; local timed out`. */
function unread(verdict: UrlVerdict, shift: LayoutShift): string {
  const reasons = verdict.reasons
    .filter(({ side }) => !failedWhole(shift, side))
    .map(({ side, reason }) => `${side} ${reason}`);
  return [
    ...reasons,
    ...(verdict.note === 'not-in-this-code' ? ['not in this code'] : []),
  ].join('; ');
}

const HEAD: Partial<Record<Reads, string>> = {
  over: 'Over the line',
  'worse-if-released': 'Worse if released',
  'local-differs': 'Local differs',
  'fixed-not-released': 'Fixed, not released',
  'removed-not-released': 'Removed, not released',
  'new-not-released': 'New, not released',
};

/** What a row says of its address, as its head and what follows it. */
function stateParts(
  verdict: UrlVerdict,
  route: string,
  shift: LayoutShift,
): [head: string | undefined, detail: string | undefined] {
  const { reads, shown } = verdict;
  if (shown === undefined) return [HEAD[reads], unread(verdict, shift)];
  const value = `${shown.side} value`;
  if (reads === 'removed-not-released')
    return [HEAD[reads], `${value}; ${lacks(shift, 'local', route)}`];
  if (reads === 'new-not-released')
    return [HEAD[reads], `${value}; ${lacks(shift, 'production', route)}`];
  const absent = missing(verdict, shift);
  if (reads === 'good' || absent !== undefined)
    return [value, absent ?? otherFigure(verdict)];
  return [HEAD[reads], [value, otherFigure(verdict)].filter(Boolean).join('; ')];
}

const joined = (parts: readonly (string | undefined)[], by: string) =>
  parts.filter((part) => part !== undefined && part !== '').join(by);

/** Why nothing lists an address of a route: once when the sides agree. */
function notAskedLine({ notAsked }: RouteVerdict): string {
  const reasons = new Set(notAsked.map(({ reason }) => reason));
  return reasons.size === 1
    ? capitalized([...reasons][0]!)
    : capitalized(notAsked.map(({ side, reason }) => `${side}: ${reason}`).join('; '));
}

function stateLine(verdict: RouteVerdict, shift: LayoutShift): string {
  const { shown, route, unconfirmed } = verdict;
  if (shown === undefined) return notAskedLine(verdict);
  const [head, detail] = stateParts(shown, route, shift);
  const waiting = unconfirmed.includes(shown.url) ? LAST_TIME : undefined;
  return capitalized(joined([head, joined([detail, waiting], '; ')], ' · '));
}

/** The addresses beside the shown one, counted; nothing when it stands for them all. */
function moreLine({ shown, others, unconfirmed }: RouteVerdict): string | undefined {
  const waiting = unconfirmed.filter((url) => url !== shown?.url).length;
  const parts = [
    others.over > 0 && `${counted(others.over, 'more URL')} over ${GOOD}`,
    others.notMeasured > 0 &&
      `${counted(others.notMeasured, shown?.shown ? 'URL' : 'more URL')} not measured`,
    waiting > 0 && `${counted(waiting, 'more URL')} not confirmed`,
    others.removed > 0 && `${counted(others.removed, 'URL')} removed, not released`,
  ].filter((part) => part !== false);
  return parts.length === 0 ? undefined : parts.join(' · ');
}

function figuresOf({ reads, shown }: UrlVerdict): ShiftFigures | undefined {
  if (shown === undefined) return undefined;
  const { viewport, value } = worseOf(shown.read);
  const better = viewport === 'mobile' ? 'desktop' : 'mobile';
  const removed = reads === 'removed-not-released';
  return {
    value,
    band: removed ? 'removed' : bandOf(value),
    text: figure(value),
    viewport,
    other: `${better} ${figure(shown.read[better])}`,
    otherOver: !removed && bandOf(shown.read[better]) !== 'good',
  };
}

function rowOf(
  verdict: RouteVerdict,
  shift: LayoutShift,
  hrefs: ReadonlyMap<string, string>,
): ShiftRow {
  const { route, shown, gap, unconfirmed, worked } = verdict;
  const figures = shown && figuresOf(shown);
  const more = moreLine(verdict);
  const moved = gap ? shown?.shown?.read.moved : undefined;
  const gapHref = gap ? hrefs.get(route) : undefined;
  const band = figures && (figures.band === 'removed' ? REMOVED : BAND[figures.band]);
  return {
    route,
    ...(shown && shown.url !== route && { url: shown.url }),
    ...(figures && { figures }),
    badges: [...(unconfirmed.length > 0 ? [NOT_CONFIRMED] : []), ...(band ? [band] : [])],
    state: stateLine(verdict, shift),
    ...(more !== undefined && { more }),
    ...(worked !== undefined && { worked: `Worked on: ${worked}` }),
    ...(moved !== undefined && { moved: { short: shortSelector(moved), full: moved } }),
    ...(gapHref !== undefined && { gapHref }),
  };
}

/* ── The card ────────────────────────────────────────────────────────── */

/** Gaps, then what is not confirmed, then the rest. */
const rankOf = ({ gap, unconfirmed }: RouteVerdict) =>
  gap ? 0 : unconfirmed.length > 0 ? 1 : 2;
const valueOf = ({ shown }: RouteVerdict) =>
  shown?.shown ? worseOf(shown.shown.read).value : -1;

/** The card's order: by rank, the worse viewport's figure, then the route's name. */
const inOrder = (a: RouteVerdict, b: RouteVerdict) =>
  rankOf(a) - rankOf(b) || valueOf(b) - valueOf(a) || (a.route < b.route ? -1 : 1);

const short = (commit: string) => commit.slice(0, 7);

/** `production v1.19.0`, or why there is none. */
function productionSource({
  version,
  commit,
  result,
}: NonNullable<LayoutShift['production']>): string {
  if (result.state === 'unmeasured') return `production not measured: ${result.reason}`;
  if (version !== undefined) return `production v${version}`;
  return `production${commit === undefined ? '' : ` ${short(commit)}`}, which states no version`;
}

/** What was read, and what each reading is of. */
function sourceLine({ production, local }: LayoutShift, commit: string): string {
  const built =
    local?.state === 'unmeasured'
      ? `local not measured: ${local.reason}`
      : `local build ${short(commit)}`;
  if (production === undefined) return `${built} · this app has no production URL`;
  const live = productionSource(production);
  const { unreleased } = production;
  if (local === undefined) return `${live} · nothing unreleased, so no local build`;
  if (unreleased.state === 'unknown')
    return `${live} · ${built} · cannot tell what is unreleased: ${unreleased.reason}`;
  return `${live} · ${built}${local.state === 'measured' ? ', with code not released' : ''}`;
}

/** The counts, all of routes. "0 gaps" is green only when nothing is left to learn. */
function countsOf(routes: readonly RouteVerdict[], slow = 0): ShiftBadge[] {
  const gaps = routes.filter((r) => r.gap).length + slow;
  const waiting = routes.filter((r) => r.unconfirmed.length > 0).length;
  const unknown = routes.filter((r) => r.shown?.shown === undefined).length;
  const settled = routes.length > 0 && waiting === 0 && unknown === 0;
  return [
    {
      label: counted(gaps, 'gap'),
      tone: gaps > 0 ? 'danger' : settled ? 'success' : 'neutral',
    },
    ...(waiting > 0
      ? [{ label: `${waiting} not confirmed`, tone: 'warning' as const }]
      : []),
    ...(unknown > 0
      ? [{ label: `${unknown} not measured`, tone: 'neutral' as const }]
      : []),
  ];
}

/** `/x, mobile 0.064, desktop 0.012`, or why it has no figure. */
function unmatchedAddress(verdict: UrlVerdict): string {
  const read = verdict.shown?.read;
  return read
    ? `${verdict.url}, mobile ${figure(read.mobile)}, desktop ${figure(read.desktop)}`
    : `${verdict.url}, not measured: ${verdict.reasons
        .map(({ side, reason }) => `${side} ${reason}`)
        .join('; ')}`;
}

function unmatchedOf(verdicts: readonly UrlVerdict[]) {
  if (verdicts.length === 0) return null;
  const lines = verdicts.map(unmatchedAddress);
  return lines.length === 1
    ? { text: `1 URL matches no known route: ${lines[0]}`, lines: [] }
    : { text: `${lines.length} URLs match no known route:`, lines };
}

/** Why no side has a figure: once when they agree. */
function failure(shift: LayoutShift): string {
  const reasons = (['production', 'local'] as const).flatMap((side) => {
    const read = sideOf(shift, side);
    return read?.state === 'unmeasured' ? [{ side, reason: read.reason }] : [];
  });
  return new Set(reasons.map(({ reason }) => reason)).size === 1
    ? capitalized(reasons[0]!.reason)
    : capitalized(reasons.map(({ side, reason }) => `${side}: ${reason}`).join('; '));
}

const group = (rows: ShiftRow[], state: string) =>
  rows.length === 0
    ? null
    : { heading: `${counted(rows.length, 'route')} ${state}`, rows };

/** A route's slow-paint gap and where its row is, for a card that draws the paints. */
interface Paints {
  routes: readonly RoutePaint[];
  hrefs: ReadonlyMap<string, string>;
}

function readingsOf(
  shift: LayoutShift,
  commit: string,
  hrefs: ReadonlyMap<string, string>,
  paints: Paints | null,
): ShiftReadings {
  const { routes, unmatched } = shiftVerdict(shift);
  const paintOf = new Map(paints?.routes.map((paint) => [paint.route, paint]));
  const slow = (route: string) => paintOf.get(route)?.gap === true;
  // A route with either gap leads: a slow paint counts as an open shift does.
  const open = (r: RouteVerdict) => (r.gap || slow(r.route) ? 0 : 1);
  const ordered = [...routes].sort((a, b) => open(a) - open(b) || inOrder(a, b));
  const drawn = (verdicts: readonly RouteVerdict[]) =>
    verdicts.map((verdict) => rowOf(verdict, shift, hrefs));
  /** A measured route with its paint beside its shift, on a card that draws paints. */
  const withPaint = (verdicts: readonly RouteVerdict[]) =>
    drawn(verdicts).map((row) => ({
      ...row,
      ...(paints && { paint: paintRow(paintOf.get(row.route), paints.hrefs) }),
    }));
  const ran = [shift.production?.result, shift.local].some(
    (s) => s?.state === 'measured',
  );
  if (!ran)
    return {
      state: 'unmeasured',
      title: 'Not measured',
      reason: failure(shift),
      notConfirmed: group(
        drawn(ordered).map((row) => ({
          ...row,
          state: `${capitalized(LAST_TIME)}, and not measured since`,
        })),
        'not confirmed',
      ),
    };
  const read = ordered.filter((r) => r.shown?.shown);
  const kept = read.filter((r) => rankOf(r) < 2 || slow(r.route)).length;
  const slowRoutes = paints?.routes.filter(({ gap }) => gap).length ?? 0;
  return {
    state: 'measured',
    counts: countsOf(routes, slowRoutes),
    bands: paints
      ? `layout shift (CLS): good ≤${GOOD} · needs work ≤${NEEDS_WORK} · poor above`
      : `good ≤${GOOD} · needs work ≤${NEEDS_WORK} · poor above`,
    ...(paints && {
      paintBands: `largest paint (LCP): good ≤${PAINT_GOOD / 1000} s · needs work ≤${PAINT_NEEDS_WORK / 1000} s · poor above`,
    }),
    source: sourceLine(shift, commit),
    ...fold(withPaint(read), Math.max(SHOWN, kept), 'route'),
    notMeasured: group(drawn(ordered.filter((r) => !r.shown?.shown)), 'not measured'),
    unmatched: unmatchedOf(unmatched),
  };
}

const LAB =
  'Lab worst case: how far each route moves when its responses arrive late on purpose. Not field data from real visits.';
const VITALS =
  "Lab figures from census's own browser: how far each route moves when its responses arrive late on purpose, and how long its largest element takes to paint on a clean load. Not field data from real visits.";
const APP_ALONE =
  'This app is not set up to be served for measuring, so its routes have no figure. Only its code is read.';
const PACKAGE_ALONE = 'A package serves no route of its own, so only its code is read.';

/**
 * A workspace's Layout shift card, or `null` when it has neither a reading nor a
 * line that may shift: a card would have nothing to say.
 */
export function layoutShiftView(m: Measurement, ws: Workspace): LayoutShiftView | null {
  const shift = layoutShiftOf(ws);
  const mayShift = mayShiftOf(ws);
  if (shift === undefined) {
    if (mayShift === null) return null;
    const caption = ws.category === 'packages' ? PACKAGE_ALONE : APP_ALONE;
    return { title: 'Layout shift', caption, readings: null, mayShift };
  }
  const hrefsOf = (kind: Gap['kind']) =>
    new Map(
      m.gaps
        .filter((gap) => gap.kind === kind && gap.workspace === ws.name)
        .map((gap) => [gap.subject, gapHash(gap.id)]),
    );
  const routes = paintVerdict(ws);
  const paints = readsPaints(routes, shift)
    ? { routes, hrefs: hrefsOf('slow-paint') }
    : null;
  return {
    title: paints ? 'Web vitals · Next.js' : 'Layout shift · Next.js',
    caption: paints ? VITALS : LAB,
    readings: readingsOf(shift, m.commit, hrefsOf('layout-shift'), paints),
    mayShift,
  };
}
