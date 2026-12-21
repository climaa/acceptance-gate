// @ts-check
//
// The colour palette and the text styles one run's tiles share.

/** @typedef {import('./pair-themes.mjs').Op} Op */
/** @typedef {import('./pair-themes.mjs').Pair} Pair */
/** @typedef {import('./pair-themes.mjs').Rgba} Rgba */

/** @param {Rgba | null} c @returns {string | null} */
export const hex = (c) =>
  c
    ? '#' +
      c
        .slice(0, 3)
        .map((v) => Math.round(v).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    : null;

/** Grows a palette of [light, dark] pairs and a table of text styles, shared by every
 *  tile written in one run so the place snippet needs one copy of each. */
export function createTables() {
  /** @type {[string | null, string | null][]} */
  const palette = [];
  /** @type {number[]} */
  const styles = [0];
  return {
    palette,
    styles,
    /** @param {Pair} pair */
    slot(pair) {
      const entry = [hex(pair.light), hex(pair.dark)];
      let i = palette.findIndex(([l, d]) => l === entry[0] && d === entry[1]);
      if (i < 0)
        i = palette.push(/** @type {[string | null, string | null]} */ (entry)) - 1;
      if (i > 254) throw new Error('more than 255 colour pairs in one run');
      return i;
    },
    /** @param {Op} op */
    style(op) {
      const ls = op.t === 't' ? (op.ls ?? 0) : 0;
      let i = styles.indexOf(ls);
      if (i < 0) i = styles.push(ls) - 1;
      return i;
    },
  };
}
