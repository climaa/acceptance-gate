// @ts-check
//
// One whole tile as an SVG, and the light preview read back from it. A first text,
// `TILE:<variant key>`, tells the place snippet which tile the pasted frame belongs to.
import { element } from './element.mjs';
import { readSentinel, sentinel } from './sentinels.mjs';

/** @typedef {import('./pair-themes.mjs').Pair} Pair */

/** Operations Pen cannot draw from an SVG; reported, never written. */
export const UNDRAWN = new Set(['img', 'g']);

/** One tile: its marker, then every paired operation in paint order.
 *  @param {{ key: string, size: [number, number], pairs: Pair[],
 *    tables: ReturnType<typeof import('./tables.mjs').createTables> }} tile
 *  @returns {{ svg: string, undrawn: string[] }} */
export function renderTile({ key, size, pairs, tables }) {
  const [w, h] = size.map(Math.round);
  const undrawn = [];
  const body = [];
  for (const pair of pairs) {
    if (UNDRAWN.has(pair.op.t)) {
      const what = `${pair.op.t === 'img' ? 'image' : 'gradient'} ${(pair.op.src ?? pair.op.img ?? '').slice(0, 60)}`;
      if (!undrawn.includes(what)) undrawn.push(what);
      continue;
    }
    const colour = sentinel(pair.flag, tables.style(pair.op), tables.slot(pair));
    body.push(
      element(pair.op, colour, (pair.flag === 2 ? pair.dark : pair.light)?.[3] ?? 1),
    );
  }
  const marker = `<text x="0" y="4" font-size="4" fill="#030000">TILE:${key}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${marker}${body.join('')}</svg>`;
  return { svg, undrawn };
}

/** The light render of a sentinel SVG, for previewing a tile against its baseline
 *  without Pen: each sentinel back to its light colour, dark-only elements dropped.
 *  @param {string} svg @param {[string | null, string | null][]} palette */
export function lightPreview(svg, palette) {
  return svg
    .replace(/<text[^>]*>TILE:[^<]*<\/text>/, '')
    .replace(
      /<(\w+)([^>]*?)(fill|stroke)="(#[0-9a-f]{6})"([^>]*?)(\/>|>[^<]*<\/text>)/g,
      (all, tag, a, prop, c, b, end) => {
        const { flag, slot } = readSentinel(c);
        if (flag === 2) return '';
        return `<${tag}${a}${prop}="${palette[slot][0]}"${b}${end}`;
      },
    );
}
