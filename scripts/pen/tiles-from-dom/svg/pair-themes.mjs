// @ts-check
//
// Pairs a story's light and dark drawing operations, one to the other.

/** @typedef {[number, number, number, number]} Rgba */
/** @typedef {{ t: string, c: Rgba | null, x?: number, y?: number, w?: number, h?: number,
 *   rx?: number, ry?: number, rad?: number, sw?: number, d?: string, s?: string,
 *   ff?: string, fs?: number, fw?: string, it?: boolean, ls?: number, cap?: string,
 *   join?: string, src?: string, img?: string }} Op */
/** @typedef {{ op: Op, light: Rgba | null, dark: Rgba | null, flag: 0 | 1 | 2 }} Pair */

/** The key two renders of one story share for the same operation: its kind, its
 *  rounded box and its text or path. A colour is deliberately not part of it.
 *  @param {Op} op */
export const opKey = (op) =>
  [
    op.t,
    Math.round(op.x ?? 0),
    Math.round(op.y ?? 0),
    Math.round(op.w ?? op.rx ?? 0),
    Math.round(op.h ?? op.ry ?? 0),
    op.s ?? '',
    (op.d ?? '').slice(0, 40),
  ].join('|');

/** Every light operation with its dark twin. One with no twin is drawn for its own
 *  theme only, which is how an icon that changes with the theme survives the trip.
 *  @param {Op[]} light @param {Op[]} dark @returns {Pair[]} */
export function pairThemes(light, dark) {
  /** @type {Map<string, number[]>} */
  const byKey = new Map();
  dark.forEach((op, i) => {
    const key = opKey(op);
    byKey.set(key, [...(byKey.get(key) ?? []), i]);
  });
  const used = new Set();
  /** @type {Pair[]} */
  const pairs = light.map((op) => {
    const twin = byKey.get(opKey(op))?.find((i) => !used.has(i));
    if (twin === undefined) return { op, light: op.c, dark: null, flag: 1 };
    used.add(twin);
    return { op, light: op.c, dark: dark[twin].c, flag: 0 };
  });
  dark.forEach((op, i) => {
    if (!used.has(i)) pairs.push({ op, light: null, dark: op.c, flag: 2 });
  });
  return pairs;
}
