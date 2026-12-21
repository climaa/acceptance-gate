/**
 * The rows of a workspace's Visual tables and the filter over them. Apart from
 * `workspace.ts`, which builds them: the tables filter in the browser, and that
 * import would lead a client component to the whole page's view.
 */
import { plural } from './words.ts';

export interface InventoryRow {
  key: string;
  name: string;
  tier: string;
  story: boolean;
  tiled: boolean;
  baselined: boolean;
  /** A story, a tile and a baseline: folded behind the "more" line past the first ten. */
  complete: boolean;
  links: { label: string; href: string }[];
}

/** One option of a table's filter: `value` is what it switches on, `label` what it says. */
export interface FilterOption {
  value: string;
  label: string;
}

/** The filter value every table starts on. */
export const ALL = 'all';

/** The value a table's filter switches to for its incomplete rows. */
export const INCOMPLETE = 'incomplete';

const INVENTORY_SHOWN = 10;

const picks = (row: InventoryRow, filter: string) =>
  filter === ALL || (filter === INCOMPLETE ? !row.complete : row.tier === filter);

/**
 * The rows a filter shows: its first ten, and every incomplete one after them, so a
 * gap is never folded away; the rest are counted on the "more" line. `expanded`
 * shows every row the filter picks.
 */
export function foldInventory(
  rows: readonly InventoryRow[],
  filter: string,
  noun: 'component' | 'screen',
  expanded = false,
): { rows: InventoryRow[]; more: string | null } {
  const picked = rows.filter((row) => picks(row, filter));
  const shown = expanded
    ? picked
    : picked.filter((row, i) => i < INVENTORY_SHOWN || !row.complete);
  const folded = picked.length - shown.length;
  return {
    rows: shown,
    more:
      folded === 0 ? null : `${folded} more ${plural(folded, noun)}, each with all three`,
  };
}
