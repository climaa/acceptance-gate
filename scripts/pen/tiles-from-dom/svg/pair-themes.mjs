// @ts-check
//
// Pairs a story's light and dark drawing operations, one to the other.

/** @typedef {import('./types.mjs').Op} Op */
/** @typedef {import('./types.mjs').Pair} Pair */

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

/** A group's pair with the pairs of what it holds, so that what one theme alone
 *  draws in a faded element stays in its group.
 *  @param {Pair} pair @param {Op | null} light @param {Op | null} dark @returns {Pair} */
const withInner = (pair, light, dark) =>
  pair.op.t === 'o'
    ? { ...pair, pairs: pairThemes(light?.ops ?? [], dark?.ops ?? []) }
    : pair;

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
    if (twin === undefined)
      return withInner({ op, light: op.c, dark: null, flag: 1 }, op, null);
    used.add(twin);
    return withInner({ op, light: op.c, dark: dark[twin].c, flag: 0 }, op, dark[twin]);
  });
  dark.forEach((op, i) => {
    if (!used.has(i))
      pairs.push(withInner({ op, light: null, dark: op.c, flag: 2 }, null, op));
  });
  return pairs;
}
