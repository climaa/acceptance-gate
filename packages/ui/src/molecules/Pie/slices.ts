/** A pie's geometry, shared by every pie here: in a 100-unit box, centre 50, 50. */

/** A slice's span, as fractions of a turn clockwise from the top. */
export interface Turn {
  start: number;
  end: number;
}

/** A count a slice can hold: a negative or non-finite one is none. */
export const countOf = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/** One span per item that counts something, clockwise from the top in the order given. */
export function turnsOf<T>(
  items: readonly T[],
  value: (item: T) => number,
): (Turn & { item: T })[] {
  const total = items.reduce((sum, item) => sum + countOf(value(item)), 0);
  if (total === 0) return [];

  let start = 0;
  return items
    .filter((item) => countOf(value(item)) > 0)
    .map((item) => {
      const end = Math.min(1, start + countOf(value(item)) / total);
      const turn = { item, start, end: end > 1 - 1e-12 ? 1 : end };
      start = turn.end;
      return turn;
    });
}

const R = 50;
const round = (n: number) => +n.toFixed(4) + 0;

function pointAt(turn: number) {
  const angle = turn * 2 * Math.PI;
  return `${round(R + R * Math.sin(angle))} ${round(R - R * Math.cos(angle))}`;
}

/**
 * The SVG path of a slice. A whole pie is two half arcs, since an arc whose
 * ends meet draws nothing.
 */
export function slicePath({ start, end }: Turn): string {
  if (end - start >= 1) {
    return `M ${R} 0 A ${R} ${R} 0 1 1 ${R} ${2 * R} A ${R} ${R} 0 1 1 ${R} 0 Z`;
  }
  const large = end - start > 0.5 ? 1 : 0;
  return `M ${R} ${R} L ${pointAt(start)} A ${R} ${R} 0 ${large} 1 ${pointAt(end)} Z`;
}
