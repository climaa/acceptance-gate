/** What a route's largest paint says on the card, beside its layout shift. */
import { listedOn } from '../layout-shift.ts';
import type { LayoutShift } from '../measurement.ts';
import {
  paintBandOf,
  type PaintVerdict,
  type RoutePaint,
  seconds,
  slowerOf,
} from '../paint.ts';
import { BAND, shortSelector } from './shared.ts';
import type { PaintFigures, PaintRow, ShiftBadge } from './types.ts';

/* ── A route's largest paint ─────────────────────────────────────────── */

const NOT_MEASURED: ShiftBadge = { label: 'not measured', tone: 'neutral' };

function paintFigures({ shown }: PaintVerdict): PaintFigures | undefined {
  if (shown === undefined) return undefined;
  const { viewport, value } = slowerOf(shown.read);
  const quicker = viewport === 'mobile' ? 'desktop' : 'mobile';
  return {
    value,
    band: paintBandOf(value),
    text: seconds(value),
    viewport,
    other: `${quicker} ${seconds(shown.read[quicker])}`,
    otherOver: paintBandOf(shown.read[quicker]) !== 'good',
  };
}

/** What a paint's figure leaves unsaid. */
function paintNote({ shown, other, fixedNotReleased, reason }: PaintVerdict) {
  if (shown === undefined)
    return `LCP not measured${reason === undefined ? '' : `: ${reason}`}`;
  if (fixedNotReleased && other)
    return `LCP fixed, not released; production ${seconds(slowerOf(other.read).value)}`;
  return undefined;
}

export function paintRow(
  paint: RoutePaint | undefined,
  hrefs: ReadonlyMap<string, string>,
): PaintRow {
  const verdict = paint?.shown;
  if (paint === undefined || verdict === undefined) return { badge: NOT_MEASURED };
  const figures = paintFigures(verdict);
  const note = paintNote(verdict);
  const largest = verdict.shown?.read.largest;
  const gapHref = paint.gap ? hrefs.get(paint.route) : undefined;
  return {
    ...(figures && { figures }),
    badge: figures ? BAND[figures.band] : NOT_MEASURED,
    ...(note !== undefined && { note }),
    ...(largest !== undefined && {
      largest: { short: shortSelector(largest), full: largest },
    }),
    ...(gapHref !== undefined && { gapHref }),
  };
}

/** Whether any side made a clean load: the card then draws the paints, and is Web vitals. */
export const readsPaints = (paints: readonly RoutePaint[], shift: LayoutShift) =>
  paints.some(({ shown }) => shown?.shown !== undefined || shown?.reason !== undefined) ||
  [shift.production?.result, shift.local].some(
    (side) =>
      side?.state === 'measured' &&
      listedOn(side).some(({ read }) => read.state !== 'absent' && read.paint),
  );
