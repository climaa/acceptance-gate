/**
 * `@/lib/design-urls` as a static build serves it: the board files themselves,
 * from the `/designs` static directory beside the page, where the console asks a
 * route with a query (`/api/designs?board=…`) that no static server can answer.
 * The same bytes either way — `designs/exports/` is what that route reads.
 *
 * But for a board a baselined screen photographs. The Shot screens draw a tile cut
 * from its board, so each export of that board moved their baselines by a few pixels:
 * under what the gate allows, and red every night in nightly-determinism, which allows
 * none. Those read a copy that no export touches (`boards/`), holding that one tile.
 *
 * `string` rather than the console's `DesignBoard`: this workspace's typecheck
 * has no `@/`, and the alias only has to answer the console's own calls.
 */

/** The boards with a copy in `boards/`, which `main.ts` serves at `/sample-boards`. */
const COPIED: readonly string[] = ['01-atoms-1'];

const directory = (board: string) =>
  COPIED.includes(board) ? '/sample-boards' : '/designs';

export const designBoardUrl = (board: string) => `${directory(board)}/${board}.png`;

export const designBoardScaleUrl = (board: string) => `${directory(board)}/${board}.json`;

export const designBoardTilesUrl = (board: string) =>
  `${directory(board)}/${board}.tiles.json`;
