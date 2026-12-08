/**
 * The Visual dimension's tile distances: how far each baselined screenshot sits
 * from the tile its board draws for it (packages/visual-diff/src/tile.mjs scores
 * one pair; the measure step reads the images and hands the scores here).
 *
 * A tile is reference beside a comparison, never a side of one (CONTEXT.md,
 * _tile_), so a distance is never a verdict. Past TILE_MISMATCH it is a gap:
 * the screenshot and its tile no longer draw the same thing, and one of them is
 * wrong — the story renders another state, or the board drew another screen.
 */
import type { TileDistance } from '../measurement.ts';

/**
 * The distance, in percent, past which a screenshot is not its tile. Measured on
 * the corpus of 6 December 2026 (408 variants): the median tile scores 0, the
 * Prose and Card tiles that drift by a few pixels score 0, and every variant past
 * 50 was a screen whose tile drew placeholders, another state or collided text.
 */
export const TILE_MISMATCH = 50;

/** One variant's score as the measure step hands it over, distance in 0–1. */
export interface TileScore {
  board: string;
  distance: number;
  sizeDelta: string | null;
}

/** A 0–1 distance as the measurement's percent: one decimal, so nothing rounds twice. */
export const asPercent = (distance: number) =>
  Math.round(Math.min(Math.max(distance, 0), 1) * 1000) / 10;

/** The story id a variant key ends with. */
export const storyOf = (key: string) => key.split('__').at(-1) ?? key;

/**
 * The rows of the variants whose story is one of `storyIds`, farthest first and,
 * at one distance, by key: what one workspace records.
 */
export function tileRows(
  scores: ReadonlyMap<string, TileScore>,
  storyIds: ReadonlySet<string>,
): TileDistance[] {
  return [...scores]
    .filter(([key]) => storyIds.has(storyOf(key)))
    .map(([key, score]) => ({
      key,
      board: score.board,
      distance: asPercent(score.distance),
      ...(score.sizeDelta === null ? {} : { sizeDelta: score.sizeDelta }),
    }))
    .sort((a, b) => b.distance - a.distance || a.key.localeCompare(b.key));
}

/** Whether a row's screenshot no longer draws what its tile does. */
export const mismatched = (row: Pick<TileDistance, 'distance'>) =>
  row.distance > TILE_MISMATCH;

/**
 * The stories with a screenshot past the line: each one is a tile-mismatch gap,
 * so the Visual counts take its component or screen as not complete. The gap
 * lowers the count, never the distance itself.
 */
export function driftedStories(scores: ReadonlyMap<string, TileScore>): Set<string> {
  return new Set(
    [...scores]
      .filter(([, score]) => mismatched({ distance: asPercent(score.distance) }))
      .map(([key]) => storyOf(key)),
  );
}

/** The bands the Visual page counts rows into, upper bound inclusive. */
export const TILE_BANDS = [
  { label: '0–5 %', upTo: 5 },
  { label: '5–25 %', upTo: 25 },
  { label: `25–${TILE_MISMATCH} %`, upTo: TILE_MISMATCH },
  { label: `over ${TILE_MISMATCH} %`, upTo: 100 },
] as const;

/** How many rows fall in each band, in TILE_BANDS order. */
export function tileBands(rows: readonly Pick<TileDistance, 'distance'>[]) {
  return TILE_BANDS.map((band, i) => {
    const above = TILE_BANDS[i - 1]?.upTo ?? -1;
    return {
      label: band.label,
      count: rows.filter((row) => row.distance > above && row.distance <= band.upTo)
        .length,
    };
  });
}
