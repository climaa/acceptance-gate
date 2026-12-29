import type { PanZoomRect } from '@gate/ui';
import { parseVariantKey } from '@gate/visual-diff/policy';
import { LOCALES } from './served-policy';
import { storyTitle } from './title';

/**
 * A crop of a design board, as the shot view keeps it: in the board PNG's own
 * pixels, in the address so a link reproduces it, and read back in CSS pixels
 * so it can be laid over a screenshot at the screenshot's scale.
 *
 * Pure and client-safe. The board's export scale — PNG pixels per design pixel —
 * comes from its sidecar (app/api/designs/route.ts); a design pixel is a CSS
 * pixel, and a screenshot is captured at one device pixel per CSS pixel, so
 * dividing by the scale is the whole conversion.
 */

const CROP_PARAM = /^(\d+),(\d+),(\d+),(\d+)$/;

/** `?crop=x,y,w,h` read back, or null for anything that is not one — a crop with
 *  no area included, since there is nothing to pin. */
export function parseCrop(value: string | null): PanZoomRect | null {
  const match = value === null ? null : CROP_PARAM.exec(value);
  if (!match) return null;

  const [x, y, width, height] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];

  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** A board's tiles, in its PNG's pixels, as designs/exports/<board>.tiles.json
 *  holds them: x, y, width, height, keyed by variant key. */
export type BoardTiles = Readonly<
  Record<string, readonly [number, number, number, number]>
>;

/**
 * The tile a variant is drawn in on the board, as a crop — or null for a variant
 * the board draws no tile for, which then opens on the whole board.
 *
 * An exact lookup: a tile's frame is named with the variant key it draws
 * (designs/STANDARD.md), so the key a screenshot is filed under is the key its
 * tile is found by. Nothing is guessed from the story's name. The name returned
 * is the story's, as a reader says it.
 */
/**
 * The key a variant's tile is filed under (inventory C6, from torn's console).
 *
 * A board draws a story listed for the locale axis once, in the first locale the
 * policy lists, and names that tile with the four-part key. So that locale's
 * five-part key finds its four-part tile; any other locale (torn's `es`) has none,
 * and every other key is its own.
 */
export function tileKey(
  variantKey: string,
  locales: readonly string[] = LOCALES,
): string {
  const cell = parseVariantKey(variantKey);
  if (cell?.locale === undefined || cell.locale !== locales[0]) return variantKey;

  return [cell.tier, cell.viewport, cell.theme, cell.id].join('__');
}

/** The name a story's tile goes by, read off its variant key alone: the same
 *  name `storyTile` gives the tile once the board's map has found it. */
export const storyTileName = (variantKey: string) =>
  storyTitle(variantKey.split('__').at(-1) ?? variantKey);

export function storyTile(
  tiles: BoardTiles,
  variantKey: string,
): { name: string; rect: PanZoomRect } | null {
  const key = tileKey(variantKey);
  const hit = Object.hasOwn(tiles, key) ? tiles[key] : undefined;
  if (!hit) return null;

  const [x, y, width, height] = hit;

  return { name: storyTileName(variantKey), rect: { x, y, width, height } };
}

/** A crop as the address carries it. */
export const cropParam = (rect: PanZoomRect) =>
  `${rect.x},${rect.y},${rect.width},${rect.height}`;

/** A crop's size in CSS pixels, at the scale its board was exported at. */
export const cssSize = (rect: PanZoomRect, scale: number) => ({
  width: rect.width / scale,
  height: rect.height / scale,
});

/** How far one arrow press moves a laid-over crop, in CSS pixels: one, or ten
 *  with Shift. */
const NUDGES: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export interface Nudge {
  x: number;
  y: number;
}

/** The offset an arrow key moves a crop to, or null for a key that is not one. */
export function nudged(at: Nudge, key: string, shift: boolean): Nudge | null {
  const step = NUDGES[key];
  if (!step) return null;

  const by = shift ? 10 : 1;

  return { x: at.x + step[0] * by, y: at.y + step[1] * by };
}

/** An offset as the overlay states it: signed, so +3, −1 reads as a direction. */
export const nudgeText = (at: Nudge) =>
  [at.x, at.y].map((n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`)).join(', ');
