// @ts-check
//
// Pen turns a pasted SVG into frames, rectangles, paths and texts but knows nothing of
// design tokens, so each colour in the SVG is a sentinel, `#FFSSPP`:
//   FF  0 both themes · 1 light only · 2 dark only (an icon that swaps with the theme)
//   SS  the text style (letter spacing), which Pen's SVG import drops
//   PP  the palette slot + 1, a [light, dark] pair the place snippet names by the
//       design token whose two values match
// The alpha rides along as fill-opacity.

/** @param {number} flag @param {number} style @param {number} slot */
export const sentinel = (flag, style, slot) =>
  '#' + [flag, style, slot + 1].map((v) => v.toString(16).padStart(2, '0')).join('');

/** The inverse, as the place snippet reads a pasted colour back (Pen may shorten a
 *  sentinel to three or four digits, and appends the alpha as two more).
 *  @param {string} colour */
export function readSentinel(colour) {
  let h = colour.slice(1);
  if (h.length <= 4) h = [...h].map((c) => c + c).join('');
  const byte = (i) => parseInt(h.slice(i, i + 2), 16);
  return {
    flag: byte(0),
    style: byte(2),
    slot: byte(4) - 1,
    alpha: h.length > 6 ? byte(6) / 255 : 1,
  };
}
