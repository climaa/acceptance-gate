// @ts-check
//
// How far a screenshot sits from its tile on a design board: the tile's crop,
// brought back to design pixels, and a score for whether the two draw the same
// layout.
//
// The tile is reference beside a comparison, never a side of one (CONTEXT.md,
// _tile_), so nothing here is a verdict, a bucket or an exit code: it is a
// distance a reader sorts by. Census records it per variant and files the far
// ones as gaps.
//
// Why not pixelmatch. A tile is drawn, not captured: its glyphs are rasterised by
// another engine and its export is box-averaged from another scale, so every line
// of text differs by a few pixels and a well-drawn tile scores in the percent.
// Worse, two screens on the same ground share most of their pixels: a tile that
// draws the report page beside a screenshot of a dialog over it scored 7.6 % —
// below a well-drawn Prose tile. What tells them apart is where the ink is.
//
// So each image is reduced to a coarse ink map: cells of CELL design pixels,
// marked when any pixel in them stands far enough from the image's ground. The
// distance is 1 minus the F1 of the two maps, a cell counting as matched when the
// other map has ink within TOLERANCE cells of it. A line that moved a few pixels
// still matches; a block of text the other side does not draw does not. Fewer than
// MIN_UNMATCHED unmatched cells read as 0: on a strip a few pixels tall, two edge
// cells would otherwise outweigh everything the two share. Measured
// over the committed corpus, the median tile scores 0 and the mismatched screens
// score 0.5 and above.
//
// The maps are read over the box the two images share from the top left, the
// same anchoring `compare.mjs` uses; a size change is reported beside the
// distance, never folded into it.

import { Buffer } from 'node:buffer';

import { PNG } from 'pngjs';

/** @typedef {{ width: number, height: number, data: Uint8Array | Buffer }} Image */

/** A cell's side, in design pixels: a line of body text is about two. */
export const CELL = 8;
/** How far, in cells, a matching cell may sit from its counterpart. */
export const TOLERANCE = 1;
/** A pixel is ink when its summed RGB sits this far from the ground's: text in
 *  either theme clears it, a card's wash or a hairline border does not. */
export const INK_DISTANCE = 300;
/** The fewest ink cells, both sides together, without a counterpart near them that
 *  a distance is read from. Fewer is a few pixels at an edge, not a layout: a 6px
 *  meter whose rounded ends the tile's crop smooths away has two, and scored 100 %
 *  on F1 alone, while a toggle whose knob sits on the other side has eight. */
export const MIN_UNMATCHED = 4;
/** Every this-many pixels is sampled when the ground is found. */
const GROUND_STRIDE = 7;

/** One channel of one pixel; 0 past the end, which a caller never reads.
 *  @param {Image} image @param {number} i @returns {number} */
const channel = (image, i) => image.data[i] ?? 0;

/** Summed RGB of the pixel starting at byte `i`. @param {Image} image @param {number} i */
const rgbSum = (image, i) =>
  channel(image, i) + channel(image, i + 1) + channel(image, i + 2);

/** @param {Uint8Array} bytes @returns {Image} */
export function decodePng(bytes) {
  return PNG.sync.read(Buffer.from(bytes));
}

/** The tile's crop, box-averaged from the export's scale down to design pixels.
 *
 *  The tile map rounds each frame's edges to whole export pixels, so the first and
 *  last export pixel on each side can be a blend of the tile and whatever the board
 *  draws next to it. A dark tile beside the light half of its board reads that
 *  seam as a column of ink on every row. The crop is therefore sampled one export
 *  pixel in from each edge: an edge cell takes its colour from its inner neighbour.
 *  @param {Image} board @param {number[]} rect @param {number} scale @returns {Image} */
export function cropToDesignPixels(board, rect, scale) {
  const [x0 = 0, y0 = 0, w = 0, h = 0] = rect;
  const width = Math.round(w / scale);
  const height = Math.round(h / scale);
  const data = new Uint8Array(width * height * 4);
  /** @type {Inset} */
  const inset = { x: [x0 + 1, x0 + w - 2], y: [y0 + 1, y0 + h - 2] };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = averageCell(board, x0 + x * scale, y0 + y * scale, scale, inset);
      const o = (y * width + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

/** @typedef {{ x: [number, number], y: [number, number] }} Inset
 *  The first and last export pixel, per axis, a cell may read: the tile's own,
 *  past the blended seam at each edge. */

/** The export pixels one design pixel covers along an axis, kept inside the inset
 *  so an edge cell reads its inner neighbour rather than the seam.
 *  @param {number} start @param {number} scale @param {[number, number]} bounds
 *  @returns {[number, number]} first pixel, and one past the last */
export function sourceSpan(start, scale, [first, last]) {
  const from = Math.min(Math.max(Math.floor(start), first), last);
  const to = Math.min(Math.max(from + 1, Math.floor(start + scale)), last + 1);
  return [from, to];
}

/** One design pixel's colour: the mean of the export pixels it covers.
 *  @param {Image} board @param {number} left @param {number} top @param {number} scale
 *  @param {Inset} inset @returns {[number, number, number]} */
export function averageCell(board, left, top, scale, inset) {
  /** @type {[number, number, number]} */
  const sum = [0, 0, 0];
  let count = 0;
  const [sx0, sx1] = sourceSpan(left, scale, inset.x);
  const [sy0, sy1] = sourceSpan(top, scale, inset.y);
  for (let sy = sy0; sy < sy1; sy += 1) {
    for (let sx = sx0; sx < sx1; sx += 1) {
      const i = (sy * board.width + sx) * 4;
      sum[0] += channel(board, i);
      sum[1] += channel(board, i + 1);
      sum[2] += channel(board, i + 2);
      count += 1;
    }
  }
  return [
    Math.round(sum[0] / count),
    Math.round(sum[1] / count),
    Math.round(sum[2] / count),
  ];
}

/** The image's ground, as summed RGB: its most common colour, five bits a channel.
 *  Not a corner: a sheet over a scrim has the scrim in its corner, and a corner
 *  read as ground would make every pixel of the sheet ink.
 *  @param {Image} image @returns {number} */
export function groundOf(image) {
  /** @type {Map<number, number>} */
  const counts = new Map();
  for (let i = 0; i < image.data.length; i += 4 * GROUND_STRIDE) {
    const key =
      ((channel(image, i) >> 3) << 10) |
      ((channel(image, i + 1) >> 3) << 5) |
      (channel(image, i + 2) >> 3);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 0;
  let ground = 0;
  for (const [key, n] of counts) {
    if (n > best) [best, ground] = [n, key];
  }
  // Each channel back to the middle of its five-bit bucket.
  return ((ground >> 10) << 3) + (((ground >> 5) & 31) << 3) + ((ground & 31) << 3) + 12;
}

/** @typedef {{ cells: Uint8Array, columns: number, rows: number }} InkMap */

/** The image's top-left `width` × `height` box as a map of ink cells.
 *  @param {Image} image @param {number} width @param {number} height @returns {InkMap} */
export function inkMap(image, width, height) {
  const ground = groundOf(image);
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const cells = new Uint8Array(columns * rows);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (Math.abs(rgbSum(image, (y * image.width + x) * 4) - ground) > INK_DISTANCE)
        cells[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] = 1;
    }
  }
  return { cells, columns, rows };
}

/** Whether `map` has ink within TOLERANCE cells of (column, row).
 *  @param {InkMap} map @param {number} column @param {number} row */
function inkNear(map, column, row) {
  const top = Math.max(0, row - TOLERANCE);
  const bottom = Math.min(map.rows - 1, row + TOLERANCE);
  const left = Math.max(0, column - TOLERANCE);
  const right = Math.min(map.columns - 1, column + TOLERANCE);
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      if (map.cells[y * map.columns + x]) return true;
    }
  }
  return false;
}

/** How many of `from`'s cells are ink, and how many of those `to` has ink near.
 *  @param {InkMap} from @param {InkMap} to
 *  @returns {{ inked: number, matched: number }} */
export function inkMatch(from, to) {
  let inked = 0;
  let matched = 0;
  for (let row = 0; row < from.rows; row += 1) {
    for (let column = 0; column < from.columns; column += 1) {
      if (!from.cells[row * from.columns + column]) continue;
      inked += 1;
      if (inkNear(to, column, row)) matched += 1;
    }
  }
  return { inked, matched };
}

/** A recall from its counts; 1 when there is no ink to match.
 *  @param {{ inked: number, matched: number }} match @returns {number} */
const recallOf = ({ inked, matched }) => (inked === 0 ? 1 : matched / inked);

/** The share of `from`'s ink cells that `to` has ink near; 1 when `from` has none.
 *  @param {InkMap} from @param {InkMap} to @returns {number} */
export const inkRecall = (from, to) => recallOf(inkMatch(from, to));

/** @param {{ width: number, height: number }} size */
const shape = ({ width, height }) => `${width}×${height}`;

/** How far a screenshot sits from its tile, both at design pixels.
 *
 *  `distance` is 0 when every ink cell on each side has ink near it on the other,
 *  or when fewer than MIN_UNMATCHED do not, and 1 when none does. `sizeDelta` is `"tile → screenshot"` when the two are not
 *  the same size, and `null` when they are.
 *  @param {Image} tile @param {Image} shot
 *  @returns {{ distance: number, sizeDelta: string | null }} */
export function tileDistance(tile, shot) {
  const width = Math.min(tile.width, shot.width);
  const height = Math.min(tile.height, shot.height);
  const drawn = inkMap(tile, width, height);
  const captured = inkMap(shot, width, height);
  const ofTile = inkMatch(drawn, captured);
  const ofShot = inkMatch(captured, drawn);
  const unmatched = ofTile.inked - ofTile.matched + (ofShot.inked - ofShot.matched);
  const precision = recallOf(ofTile);
  const recall = recallOf(ofShot);
  const f1 =
    precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const sameSize = tile.width === shot.width && tile.height === shot.height;
  return {
    distance: unmatched < MIN_UNMATCHED ? 0 : 1 - f1,
    sizeDelta: sameSize ? null : `${shape(tile)} → ${shape(shot)}`,
  };
}
