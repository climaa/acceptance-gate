/** A long list's first rows, and the rest behind a control that says how many. */
import { counted } from './words.ts';

/** The rows a list shows before it folds. */
export const SHOWN = 10;

/** Rows behind a fold, and what its control says closed and open. */
export interface Fold<Row> {
  rows: Row[];
  show: string;
  hide: string;
}

/** The first `shown` rows, and the rest behind a fold that says how many it hides. */
export function fold<Row>(
  rows: readonly Row[],
  shown: number,
  noun: string,
): { rows: Row[]; folded: Fold<Row> | null } {
  const hidden = rows.slice(shown);
  return {
    rows: rows.slice(0, shown),
    folded:
      hidden.length === 0
        ? null
        : {
            rows: hidden,
            show: `Show ${counted(hidden.length, `more ${noun}`)}`,
            hide: `Hide ${counted(hidden.length, noun)}`,
          },
  };
}
