/**
 * What a board row passes and fails, for the page as well as the measure step. Its
 * own module, free of Node, because the page's view reads it in the browser; the
 * collector (`collect/boards.ts`) reads the files and Node's path helpers.
 */
import type { BoardRow } from './measurement.ts';

/** A row with every check that applies passed. */
export const boardComplete = (row: BoardRow): boolean =>
  row.png &&
  row.json &&
  row.tiles !== false &&
  row.console !== false &&
  row.screens !== false;

/** The checks a row fails, by the name its column carries. */
export function boardMissing(row: BoardRow): string[] {
  const checks: [string, boolean | null][] = [
    ['png', row.png],
    ['json', row.json],
    ['tiles', row.tiles],
    ['console', row.console],
    ['screens', row.screens],
  ];
  return checks.filter(([, ok]) => ok === false).map(([name]) => name);
}
