/**
 * What an app's layout shift comes to, from what production and the local build
 * each read: what one address reads as and whether it is a gap, then what a route
 * makes of its addresses (CONTEXT.md, _layout shift_).
 *
 * A gap follows the newest code. An address fixed here and not released is closed;
 * one that is worse here is open before it ships. When it cannot be known whether
 * the two sides differ (`unreleased: unknown`), a good local reading closes nothing.
 *
 * The one place these rules are: the gap, the validator and the page all read it, so
 * none can disagree. No Node import, since the page runs in a browser.
 */
import type {
  Gap,
  LayoutShift,
  MeasuredUrl,
  ShiftSide,
  ShiftUrl,
  Workspace,
} from './measurement.ts';

/** The bands' upper bounds, inclusive: a gap opens above the first. */
export const GOOD = 0.1;
export const NEEDS_WORK = 0.25;

/** The largest paint's lines, in milliseconds: the library's own. */
export const PAINT_GOOD = 2500;
export const PAINT_NEEDS_WORK = 4000;

export type Band = 'good' | 'needs-work' | 'poor';

export function bandOf(value: number): Band {
  if (value <= GOOD) return 'good';
  return value <= NEEDS_WORK ? 'needs-work' : 'poor';
}

/** The viewport that shifts more, and by how much; the phone when both read the same. */
export const worseOf = ({ mobile, desktop }: Pick<MeasuredUrl, 'mobile' | 'desktop'>) =>
  desktop > mobile
    ? { viewport: 'desktop' as const, value: desktop }
    : { viewport: 'mobile' as const, value: mobile };

const isOver = (read: MeasuredUrl) => bandOf(worseOf(read).value) !== 'good';

export type SideName = 'production' | 'local';

/** What one address reads as. */
export type Reads =
  | 'good'
  | 'over'
  /** Good in production and over here: releasing it makes it worse. */
  | 'worse-if-released'
  /** The two sides disagree, and it is not known whether their code does. */
  | 'local-differs'
  | 'fixed-not-released'
  | 'removed-not-released'
  | 'new-not-released'
  | 'not-measured';

/** What the side that does not decide adds. */
export type SideNote =
  'local-not-measured' | 'production-not-measured' | 'not-in-this-code';

/** One address as each side has it; a side is absent from here when it was not run. */
export interface UrlSides {
  url: string;
  /** Absent: the app states no published address. */
  production?: ShiftUrl;
  /** Absent: nothing is unreleased, so it was not run. */
  local?: ShiftUrl;
  /** Absent with `production`. */
  unreleased?: 'none' | 'some' | 'unknown';
}

export interface UrlVerdict {
  url: string;
  reads: Reads;
  gap: boolean;
  /** The side that decides, with its figures. Absent: no side has any. */
  shown?: { side: SideName; read: MeasuredUrl };
  /** The other side's figures, when it has them too. */
  other?: { side: SideName; read: MeasuredUrl };
  note?: SideNote;
  /** Why a side that was asked gave no figure. */
  reasons: { side: SideName; reason: string }[];
}

type Outcome = Omit<UrlVerdict, 'url' | 'reasons'>;

const measured = (read: ShiftUrl | undefined) =>
  read?.state === 'measured' ? read : undefined;

/** One side's figures deciding alone: over the line is a gap. */
const decidedBy = (side: SideName, read: MeasuredUrl): Outcome => ({
  reads: isOver(read) ? 'over' : 'good',
  gap: isOver(read),
  shown: { side, read },
});

/** Both sides have figures. When they agree the figures are local's, the newest code's. */
function bothRead(
  production: MeasuredUrl,
  local: MeasuredUrl,
  unreleased: UrlSides['unreleased'],
): Outcome {
  const live = { side: 'production' as const, read: production };
  const here = { side: 'local' as const, read: local };
  if (isOver(production) === isOver(local))
    return { ...decidedBy('local', local), other: live };
  if (unreleased === 'some')
    return {
      reads: isOver(local) ? 'worse-if-released' : 'fixed-not-released',
      gap: isOver(local),
      shown: here,
      other: live,
    };
  const [shown, other] = isOver(local) ? [here, live] : [live, here];
  return { reads: 'local-differs', gap: true, shown, other };
}

function onlyProductionRead(
  read: MeasuredUrl,
  { local, unreleased }: Pick<UrlSides, 'local' | 'unreleased'>,
): Outcome {
  const decided = decidedBy('production', read);
  if (local === undefined) return decided;
  if (local.state !== 'absent') return { ...decided, note: 'local-not-measured' };
  return unreleased === 'some'
    ? { ...decided, reads: 'removed-not-released', gap: false }
    : { ...decided, note: 'not-in-this-code' };
}

function onlyLocalRead(read: MeasuredUrl, production: UrlSides['production']): Outcome {
  const decided = decidedBy('local', read);
  if (production === undefined) return decided;
  return production.state === 'absent'
    ? { ...decided, reads: 'new-not-released' }
    : { ...decided, note: 'production-not-measured' };
}

function outcomeOf(sides: UrlSides): Outcome {
  const production = measured(sides.production);
  const local = measured(sides.local);
  if (production && local) return bothRead(production, local, sides.unreleased);
  if (production) return onlyProductionRead(production, sides);
  if (local) return onlyLocalRead(local, sides.production);
  if (sides.production?.state === 'absent')
    return { reads: 'new-not-released', gap: false };
  const gone = sides.local?.state === 'absent';
  return { reads: 'not-measured', gap: false, ...(gone && { note: 'not-in-this-code' }) };
}

/** What one address reads as, and whether it is a gap. */
export function decideUrl(sides: UrlSides): UrlVerdict {
  const reasons = (['production', 'local'] as const).flatMap((side) => {
    const read = sides[side];
    return read?.state === 'unmeasured' ? [{ side, reason: read.reason }] : [];
  });
  return { url: sides.url, ...outcomeOf(sides), reasons };
}

/** The figure an address is judged by, on its worse viewport; -1 when it has none. */
const valueOf = ({ shown }: UrlVerdict) => (shown ? worseOf(shown.read).value : -1);

/** One route, from all its addresses. */
export interface RouteVerdict {
  route: string;
  /** Some address of it is open. One gap, whatever their number. */
  gap: boolean;
  /** The address the route is shown by. Absent: nothing lists one. */
  shown?: UrlVerdict;
  /** Every open address, the highest first. */
  open: UrlVerdict[];
  /**
   * The addresses beside the shown one. A removed one is never counted as over, and
   * one that is not confirmed is counted there and not as not measured.
   */
  others: { over: number; notMeasured: number; removed: number };
  /** Its addresses whose gap was open and that have not been measured since. */
  unconfirmed: string[];
  /** Why no address of it is known, by the side that says so. */
  notAsked: { side: SideName; reason: string }[];
  /** The note that its gap is being worked on; only while there is one. */
  worked?: string;
}

/**
 * How well an address stands for its route: an open one, then one with a figure,
 * then one with none. One this code no longer has stands only when nothing else is left.
 */
function standing(verdict: UrlVerdict): number {
  if (verdict.gap) return 0;
  if (verdict.reads === 'removed-not-released') return 3;
  if (verdict.shown) return 1;
  return verdict.note === 'not-in-this-code' ? 4 : 2;
}

/** An address on both sides as recorded, before a missing reading is given its reason. */
interface Listed {
  url: string;
  route?: string;
  production?: ShiftUrl;
  local?: ShiftUrl;
}

export type MeasuredSide = Extract<ShiftSide, { state: 'measured' }>;

/** An address of a side, and the route it is filed under; none when no route answers it. */
export type Filed =
  | { route: string; read: ShiftUrl }
  | { route?: undefined; read: MeasuredSide['unmatched'][number] };

/** Every address of a side that ran. */
export const listedOn = (side: MeasuredSide): Filed[] => [
  ...side.routes.flatMap((r) =>
    r.state === 'asked' ? r.urls.map((read) => ({ route: r.route, read })) : [],
  ),
  ...side.unmatched.map((read) => ({ read })),
];

/** Every address any side lists or that is not confirmed, once. Local's route wins: it is the newest. */
function listedUrls({ production, local, unconfirmed }: LayoutShift): Listed[] {
  const byUrl = new Map<string, Listed>();
  const sides = [
    ['local', local],
    ['production', production?.result],
  ] as const;
  for (const [name, side] of sides) {
    if (side?.state !== 'measured') continue;
    for (const { route, read } of listedOn(side)) {
      const known = byUrl.get(read.url);
      byUrl.set(read.url, {
        ...known,
        url: read.url,
        route: known?.route ?? route,
        [name]: read,
      });
    }
  }
  for (const { route, url } of unconfirmed) {
    const known = byUrl.get(url);
    byUrl.set(url, { ...known, url, route: known?.route ?? route });
  }
  return [...byUrl.values()];
}

const NOT_LISTED = 'not asked for: this side does not list it';

/** Why a side that ran has nothing for an address: its own reason, else its route's. */
function missingReason(side: ShiftSide, route: string | undefined): string {
  if (side.state === 'unmeasured') return side.reason;
  const own = side.routes.find((r) => r.route === route);
  return own?.state === 'not-asked' ? own.reason : NOT_LISTED;
}

/**
 * A listed address as {@link decideUrl} takes it. A row that is missing from a side
 * that ran is not measured there, with a reason: absence is only ever stated.
 */
function sidesOf({ url, route, ...reads }: Listed, shift: LayoutShift): UrlSides {
  const on = (side: ShiftSide, read: ShiftUrl | undefined): ShiftUrl =>
    read ?? { state: 'unmeasured', url, reason: missingReason(side, route) };
  const { production, local } = shift;
  return {
    url,
    ...(production && {
      production: on(production.result, reads.production),
      unreleased: production.unreleased.state,
    }),
    ...(local && { local: on(local, reads.local) }),
  };
}

/** Every address any side lists, with the route it is filed under and each side's record. */
export const listedSides = (shift: LayoutShift) =>
  listedUrls(shift).map((listed) => ({
    route: listed.route,
    sides: sidesOf(listed, shift),
  }));

/** The routes a side knows no address of, with its reason. */
const notAskedOn = (side: SideName, result: ShiftSide | undefined) =>
  result?.state === 'measured'
    ? result.routes.flatMap((r) =>
        r.state === 'not-asked' ? [{ side, route: r.route, reason: r.reason }] : [],
      )
    : [];

function routeVerdict(
  route: string,
  verdicts: readonly UrlVerdict[],
  shift: LayoutShift,
): RouteVerdict {
  const ranked = [...verdicts].sort(
    (a, b) =>
      standing(a) - standing(b) || valueOf(b) - valueOf(a) || (a.url < b.url ? -1 : 1),
  );
  const [shown, ...rest] = ranked;
  const open = ranked.filter((v) => v.gap);
  const waiting = new Set(shift.unconfirmed.map(({ url }) => url));
  const worked = open.length > 0 ? shift.worked?.[route] : undefined;
  const notAsked = [
    ...notAskedOn('production', shift.production?.result),
    ...notAskedOn('local', shift.local),
  ].filter((r) => r.route === route);
  return {
    route,
    gap: open.length > 0,
    ...(shown && { shown }),
    open,
    others: {
      over: rest.filter((v) => v.gap).length,
      notMeasured: rest.filter((v) => v.shown === undefined && !waiting.has(v.url))
        .length,
      removed: rest.filter((v) => v.reads === 'removed-not-released').length,
    },
    unconfirmed: ranked.map((v) => v.url).filter((url) => waiting.has(url)),
    notAsked: notAsked.map(({ side, reason }) => ({ side, reason })),
    ...(worked !== undefined && { worked }),
  };
}

/** An app's layout shift, per route by name, and the addresses no route answers. */
export interface ShiftVerdict {
  routes: RouteVerdict[];
  /** Each with its figures or its reason. Never a gap: there is no route to file it under. */
  unmatched: UrlVerdict[];
}

/** What a workspace's recorded layout shift comes to. */
export function shiftVerdict(shift: LayoutShift): ShiftVerdict {
  const byRoute = new Map<string, UrlVerdict[]>();
  for (const { route } of [
    ...notAskedOn('production', shift.production?.result),
    ...notAskedOn('local', shift.local),
  ])
    byRoute.set(route, []);
  const unmatched: UrlVerdict[] = [];
  for (const listed of listedUrls(shift)) {
    const verdict = decideUrl(sidesOf(listed, shift));
    if (listed.route === undefined) unmatched.push({ ...verdict, gap: false });
    else byRoute.set(listed.route, [...(byRoute.get(listed.route) ?? []), verdict]);
  }
  return {
    routes: [...byRoute]
      .map(([route, verdicts]) => routeVerdict(route, verdicts, shift))
      .sort((a, b) => (a.route < b.route ? -1 : 1)),
    unmatched,
  };
}

/** The side that confirms what was open: production, or the only one there is. */
const confirmingSide = ({ production, local }: Omit<LayoutShift, 'unconfirmed'>) =>
  production ? production.result : local;

const openIn = (shift: LayoutShift) =>
  shiftVerdict(shift).routes.flatMap(({ route, open }) =>
    open.map(({ url }) => ({ route, url })),
  );

/**
 * The addresses whose gap was open, or already not confirmed, in the previous
 * measurement and that the confirming side did not measure in this one. One leaves
 * when that side measures it, states it absent or no longer lists it, or when its
 * gap is open again. A side that failed as a whole settles none.
 */
export function unconfirmedIn(
  previous: LayoutShift | undefined,
  now: Omit<LayoutShift, 'unconfirmed'>,
): LayoutShift['unconfirmed'] {
  if (previous === undefined) return [];
  const waiting = new Map(
    [...previous.unconfirmed, ...openIn(previous)].map((w) => [w.url, w]),
  );
  const open = new Set(openIn({ ...now, unconfirmed: [] }).map(({ url }) => url));
  const side = confirmingSide(now);
  const missed =
    side?.state === 'measured'
      ? new Set(
          listedOn(side)
            .filter(({ read }) => read.state === 'unmeasured')
            .map(({ read }) => read.url),
        )
      : undefined;
  return [...waiting.values()].filter(
    ({ url }) => !open.has(url) && (missed === undefined || missed.has(url)),
  );
}

/**
 * The `worked` notes that can go: their route has no gap, and every address of it
 * reads good on the confirming side.
 */
export function finishedNotes(shift: LayoutShift): string[] {
  const side = confirmingSide(shift);
  if (side?.state !== 'measured') return [];
  const gaps = new Set(openIn(shift).map(({ route }) => route));
  return Object.keys(shift.worked ?? {}).filter((route) => {
    const reads = listedOn(side)
      .filter((listed) => listed.route === route && listed.read.state !== 'absent')
      .map(({ read }) => measured(read));
    return (
      !gaps.has(route) &&
      reads.length > 0 &&
      reads.every((read) => read !== undefined && !isOver(read))
    );
  });
}

/** A workspace's recorded layout shift; none when Visual is unmeasured or holds none. */
export const layoutShiftOf = (ws: Workspace): LayoutShift | undefined =>
  ws.dimensions.visual.state === 'measured'
    ? ws.dimensions.visual.layoutShift
    : undefined;

/** An open address as the gap's command names it. */
export interface OpenUrl {
  url: string;
  value: number;
  viewport: 'mobile' | 'desktop';
  /** The element that moved, not the one that pushed it. */
  moved?: string;
  /** A slow paint's element: the largest one the page drew. */
  largest?: string;
}

/** The open addresses behind a `layout-shift` gap; none for a kind this module does not judge. */
export function openUrls(ws: Workspace, gap: Pick<Gap, 'kind' | 'subject'>): OpenUrl[] {
  const shift = layoutShiftOf(ws);
  if (gap.kind !== 'layout-shift' || shift === undefined) return [];
  const route = shiftVerdict(shift).routes.find((r) => r.route === gap.subject);
  return (route?.open ?? []).flatMap(({ url, shown }) =>
    shown
      ? [
          {
            url,
            ...worseOf(shown.read),
            ...(shown.read.moved !== undefined && { moved: shown.read.moved }),
          },
        ]
      : [],
  );
}
