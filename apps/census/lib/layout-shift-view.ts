/**
 * The Layout shift card of `/[workspace]`, as plain data: every word it shows is
 * decided here, from what `layout-shift.ts` makes of the recorded readings and
 * from the lines of code that may shift the page. The component only draws it.
 *
 * One row per route, shown by the address `layout-shift.ts` picks for it. The side
 * that decides gives the figure; the other is a note.
 */
import { gapHash } from './filter.ts';
import { mayShiftPrompt } from './gap-prompt.ts';
import {
  type Band,
  bandOf,
  GOOD,
  layoutShiftOf,
  NEEDS_WORK,
  type Reads,
  type RouteVerdict,
  shiftVerdict,
  type SideName,
  type UrlVerdict,
  worseOf,
} from './layout-shift.ts';
import type {
  Gap,
  LayoutShift,
  MayShiftRow,
  Measurement,
  ShiftSide,
  Workspace,
} from './measurement.ts';

/** The rows a list shows before it folds. */
const SHOWN = 10;

export type ShiftTone = 'neutral' | 'success' | 'warning' | 'danger';

export interface ShiftBadge {
  label: string;
  tone: ShiftTone;
}

export interface ShiftFigures {
  /** What the bar draws: the worse viewport's. */
  value: number;
  band: Band | 'removed';
  text: string;
  viewport: 'mobile' | 'desktop';
  other: string;
  /** The better viewport is over the line too. */
  otherOver: boolean;
}

export interface ShiftRow {
  route: string;
  /** The address the figures are of, when it is not the route's own name. */
  url?: string;
  /** Absent: no side has a figure. */
  figures?: ShiftFigures;
  badges: ShiftBadge[];
  /** What the address reads as, and what the other side adds. */
  state: string;
  /** Its other addresses, counted. */
  more?: string;
  worked?: string;
  /** The element that moved, on a row with a gap: its selector's last two parts, and the whole to copy. */
  moved?: { short: string; full: string };
  /** Its row in the page's Gaps section. */
  gapHref?: string;
}

/** Rows behind a fold, and what its control says closed and open. */
export interface Fold<Row> {
  rows: Row[];
  show: string;
  hide: string;
}

export interface MayShiftView {
  heading: string;
  caption: string;
  rows: MayShiftLine[];
  folded: Fold<MayShiftLine> | null;
}

export interface MayShiftLine {
  id: string;
  /** `file:line`, relative to the workspace. */
  place: string;
  cause: string;
  prompt: string;
  label: string;
}

export type ShiftReadings =
  | {
      state: 'measured';
      counts: ShiftBadge[];
      bands: string;
      source: string;
      rows: ShiftRow[];
      folded: Fold<ShiftRow> | null;
      /** The routes with no figure on any side, never folded. */
      notMeasured: { heading: string; rows: ShiftRow[] } | null;
      /** The addresses no route answers: a sentence, and a line each when there are more. */
      unmatched: { text: string; lines: string[] } | null;
    }
  | {
      state: 'unmeasured';
      title: string;
      reason: string;
      notConfirmed: { heading: string; rows: ShiftRow[] } | null;
    };

export interface LayoutShiftView {
  title: string;
  caption: string;
  /** `null` where nothing measures the workspace's routes: its files alone. */
  readings: ShiftReadings | null;
  mayShift: MayShiftView | null;
}

const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const figure = (value: number) => value.toFixed(3);

/* ── One route ───────────────────────────────────────────────────────── */

const LAST_TIME = `over ${GOOD} last time`;

const BAND: Record<Band, ShiftBadge> = {
  good: { label: 'good', tone: 'success' },
  'needs-work': { label: 'needs work', tone: 'warning' },
  poor: { label: 'poor', tone: 'danger' },
};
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
    ? capital([...reasons][0]!)
    : capital(notAsked.map(({ side, reason }) => `${side}: ${reason}`).join('; '));
}

function stateLine(verdict: RouteVerdict, shift: LayoutShift): string {
  const { shown, route, unconfirmed } = verdict;
  if (shown === undefined) return notAskedLine(verdict);
  const [head, detail] = stateParts(shown, route, shift);
  const waiting = unconfirmed.includes(shown.url) ? LAST_TIME : undefined;
  return capital(joined([head, joined([detail, waiting], '; ')], ' · '));
}

/** The addresses beside the shown one, counted; nothing when it stands for them all. */
function moreLine({ shown, others, unconfirmed }: RouteVerdict): string | undefined {
  const waiting = unconfirmed.filter((url) => url !== shown?.url).length;
  const parts = [
    others.over > 0 && `${count(others.over, 'more URL')} over ${GOOD}`,
    others.notMeasured > 0 &&
      `${count(others.notMeasured, shown?.shown ? 'URL' : 'more URL')} not measured`,
    waiting > 0 && `${count(waiting, 'more URL')} not confirmed`,
    others.removed > 0 && `${count(others.removed, 'URL')} removed, not released`,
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

/** `main>div.a>p.b` → `… >div.a>p.b`: the last two parts, enough to know it by. */
function shortSelector(full: string): string {
  const parts = full.split('>');
  return parts.length < 3 ? full : `… >${parts.slice(-2).join('>')}`;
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

/** The first `shown` rows, and the rest behind a fold that says how many it hides. */
function fold<Row>(rows: readonly Row[], shown: number, noun: string) {
  const hidden = rows.slice(shown);
  return {
    rows: rows.slice(0, shown),
    folded:
      hidden.length === 0
        ? null
        : {
            rows: hidden,
            show: `Show ${count(hidden.length, `more ${noun}`)}`,
            hide: `Hide ${count(hidden.length, noun)}`,
          },
  };
}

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
function countsOf(routes: readonly RouteVerdict[]): ShiftBadge[] {
  const gaps = routes.filter((r) => r.gap).length;
  const waiting = routes.filter((r) => r.unconfirmed.length > 0).length;
  const unknown = routes.filter((r) => r.shown?.shown === undefined).length;
  const settled = routes.length > 0 && waiting === 0 && unknown === 0;
  return [
    {
      label: count(gaps, 'gap'),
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
    ? capital(reasons[0]!.reason)
    : capital(reasons.map(({ side, reason }) => `${side}: ${reason}`).join('; '));
}

const group = (rows: ShiftRow[], state: string) =>
  rows.length === 0 ? null : { heading: `${count(rows.length, 'route')} ${state}`, rows };

function readingsOf(
  shift: LayoutShift,
  commit: string,
  hrefs: ReadonlyMap<string, string>,
): ShiftReadings {
  const { routes, unmatched } = shiftVerdict(shift);
  const ordered = [...routes].sort(inOrder);
  const drawn = (verdicts: readonly RouteVerdict[]) =>
    verdicts.map((verdict) => rowOf(verdict, shift, hrefs));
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
          state: `${capital(LAST_TIME)}, and not measured since`,
        })),
        'not confirmed',
      ),
    };
  const read = ordered.filter((r) => r.shown?.shown);
  const kept = read.filter((r) => rankOf(r) < 2).length;
  return {
    state: 'measured',
    counts: countsOf(routes),
    bands: `good ≤${GOOD} · needs work ≤${NEEDS_WORK} · poor above`,
    source: sourceLine(shift, commit),
    ...fold(drawn(read), Math.max(SHOWN, kept), 'route'),
    notMeasured: group(drawn(ordered.filter((r) => !r.shown?.shown)), 'not measured'),
    unmatched: unmatchedOf(unmatched),
  };
}

const CAUSE: Record<MayShiftRow['cause'], string> = {
  'image-without-size': '<img> without width and height',
  'suspense-without-fallback': '<Suspense> without a fallback',
};

function mayShiftOf(ws: Workspace): MayShiftView | null {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured' || !visual.mayShift?.length) return null;
  // Two tags of one cause on one line are one place to look at, and one command.
  const places = new Map(
    visual.mayShift.map((row) => [`${row.file}:${row.line} ${row.cause}`, row]),
  );
  const rows = [...places].map(([id, row]) => {
    const place = `${row.file}:${row.line}`;
    return {
      id,
      place,
      cause: CAUSE[row.cause],
      prompt: mayShiftPrompt(ws.path, row),
      label: `Copy /sc:improve prompt for ${place}, ${CAUSE[row.cause]}`,
    };
  });
  return {
    heading: `${count(rows.length, 'place')} in the code may shift`,
    caption:
      'Read in the source, not measured. A risk, not a shift that was seen; it opens no gap.',
    ...fold(rows, SHOWN, 'place'),
  };
}

const LAB =
  'Lab worst case: how far each route moves when its responses arrive late on purpose. Not field data from real visits.';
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
  const isOurs = (gap: Gap) => gap.kind === 'layout-shift' && gap.workspace === ws.name;
  const hrefs = new Map(
    m.gaps.filter(isOurs).map((gap) => [gap.subject, gapHash(gap.id)]),
  );
  return {
    title: 'Layout shift · Next.js',
    caption: LAB,
    readings: readingsOf(shift, m.commit, hrefs),
    mayShift,
  };
}
