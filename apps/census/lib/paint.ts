/**
 * What an app's recorded largest paints come to (CONTEXT.md, _largest paint_): per
 * address, which side decides and whether it is slow; per route, one gap whatever
 * the number of slow addresses. Nothing here is stored: the measurement holds what
 * each side read, and this is worked out from it each time.
 *
 * The side that decides is chosen as for the layout shift. With code not released,
 * the local build decides: a paint made quick there closes its gap before the
 * release. With none, two sides that disagree leave the gap open on the slower.
 */
import {
  type Band,
  layoutShiftOf,
  listedSides,
  type OpenUrl,
  PAINT_GOOD,
  PAINT_NEEDS_WORK,
  type SideName,
  type UrlSides,
} from './layout-shift.ts';
import type { Gap, Paint, ShiftUrl, Workspace } from './measurement.ts';

export type MeasuredPaint = Extract<Paint, { state: 'measured' }>;

export function paintBandOf(ms: number): Band {
  if (ms <= PAINT_GOOD) return 'good';
  return ms <= PAINT_NEEDS_WORK ? 'needs-work' : 'poor';
}

/** The slower viewport, and its figure; the phone when both read the same. */
export const slowerOf = ({
  mobile,
  desktop,
}: Pick<MeasuredPaint, 'mobile' | 'desktop'>) =>
  desktop > mobile
    ? { viewport: 'desktop' as const, value: desktop }
    : { viewport: 'mobile' as const, value: mobile };

/** Past the second line: only a poor paint opens a gap. */
const isSlow = (read: MeasuredPaint) => slowerOf(read).value > PAINT_NEEDS_WORK;

type Shown = { side: SideName; read: MeasuredPaint };

export interface PaintVerdict {
  url: string;
  gap: boolean;
  /** The side that decides, with its figures. Absent: no side read a paint. */
  shown?: Shown;
  /** The other side's figures, when it read one too. */
  other?: Shown;
  /** Slow in production and no longer here, with code not released. */
  fixedNotReleased: boolean;
  /** Why a side that made the clean load gave no figure; the first one. */
  reason?: string;
}

const paintOf = (read: ShiftUrl | undefined) =>
  read === undefined || read.state === 'absent' ? undefined : read.paint;
const measured = (read: ShiftUrl | undefined) => {
  const paint = paintOf(read);
  return paint?.state === 'measured' ? paint : undefined;
};

type Outcome = Pick<PaintVerdict, 'gap' | 'shown' | 'other' | 'fixedNotReleased'>;

const decidedBy = (shown: Shown, other?: Shown): Outcome => ({
  gap: isSlow(shown.read),
  shown,
  ...(other && { other }),
  fixedNotReleased: false,
});

function bothRead(live: Shown, here: Shown, unreleased: UrlSides['unreleased']): Outcome {
  if (isSlow(live.read) === isSlow(here.read)) return decidedBy(here, live);
  if (unreleased === 'some')
    return { ...decidedBy(here, live), fixedNotReleased: isSlow(live.read) };
  return isSlow(here.read) ? decidedBy(here, live) : decidedBy(live, here);
}

/** What one address's largest paint reads as, and whether it is a gap. */
export function decidePaint(sides: UrlSides): PaintVerdict {
  const production = measured(sides.production);
  const local = measured(sides.local);
  const live = production && { side: 'production' as const, read: production };
  const here = local && { side: 'local' as const, read: local };
  const reason = [sides.production, sides.local]
    .map(paintOf)
    .flatMap((paint) => (paint?.state === 'unmeasured' ? [paint.reason] : []))[0];
  const single = here ?? live;
  const outcome: Outcome =
    live && here
      ? bothRead(live, here, sides.unreleased)
      : single
        ? decidedBy(single)
        : { gap: false, fixedNotReleased: false };
  return { url: sides.url, ...outcome, ...(reason !== undefined && { reason }) };
}

/** The figure an address is judged by, on its slower viewport; -1 when it has none. */
const valueOf = ({ shown }: PaintVerdict) => (shown ? slowerOf(shown.read).value : -1);

/** One route's largest paint, from all its addresses. */
export interface RoutePaint {
  route: string;
  /** Some address of it is slow. One gap, whatever their number. */
  gap: boolean;
  /** The address the route is shown by: a slow one, else its slowest. Absent: none listed. */
  shown?: PaintVerdict;
  /** Every slow address, the slowest first. */
  open: PaintVerdict[];
}

/** An app's largest paints, per route by name. An address no route answers is in none. */
export function paintVerdict(ws: Workspace): RoutePaint[] {
  const shift = layoutShiftOf(ws);
  if (shift === undefined) return [];
  const byRoute = new Map<string, PaintVerdict[]>();
  for (const { route, sides } of listedSides(shift)) {
    if (route === undefined) continue;
    byRoute.set(route, [...(byRoute.get(route) ?? []), decidePaint(sides)]);
  }
  return [...byRoute]
    .map(([route, verdicts]) => {
      const ranked = [...verdicts].sort(
        (a, b) =>
          Number(b.gap) - Number(a.gap) ||
          valueOf(b) - valueOf(a) ||
          (a.url < b.url ? -1 : 1),
      );
      const open = ranked.filter((verdict) => verdict.gap);
      const [shown] = ranked;
      return { route, gap: open.length > 0, ...(shown && { shown }), open };
    })
    .sort((a, b) => (a.route < b.route ? -1 : 1));
}

/** `4.8 s`: one decimal, as the card and a gap's title say it. */
export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The slow addresses behind a `slow-paint` gap, as its command names them; none for any other kind. */
export function slowUrls(ws: Workspace, gap: Pick<Gap, 'kind' | 'subject'>): OpenUrl[] {
  if (gap.kind !== 'slow-paint') return [];
  const route = paintVerdict(ws).find((r) => r.route === gap.subject);
  return (route?.open ?? []).flatMap(({ url, shown }) =>
    shown
      ? [
          {
            url,
            ...slowerOf(shown.read),
            ...(shown.read.largest !== undefined && { largest: shown.read.largest }),
          },
        ]
      : [],
  );
}
