import type { BoardHomes } from '@/lib/comparison';
import { asBoard, type Board } from '@/lib/served-config';
import atoms1 from '../../../../designs/exports/01-atoms-1.tiles.json';
import atoms2 from '../../../../designs/exports/01-atoms-2.tiles.json';
import molecules1 from '../../../../designs/exports/02-molecules-1.tiles.json';
import molecules2 from '../../../../designs/exports/02-molecules-2.tiles.json';
import molecules3 from '../../../../designs/exports/02-molecules-3.tiles.json';
import organisms1 from '../../../../designs/exports/03-organisms-1.tiles.json';
import organisms2 from '../../../../designs/exports/03-organisms-2.tiles.json';
import organisms3 from '../../../../designs/exports/03-organisms-3.tiles.json';
import templates from '../../../../designs/exports/04-templates.tiles.json';
import screens1 from '../../../../designs/exports/05-screens-visual-diff-ui-1.tiles.json';
import screens2 from '../../../../designs/exports/05-screens-visual-diff-ui-2.tiles.json';
import screens3 from '../../../../designs/exports/05-screens-visual-diff-ui-3.tiles.json';
import screens4 from '../../../../designs/exports/05-screens-visual-diff-ui-4.tiles.json';
import screens5 from '../../../../designs/exports/05-screens-visual-diff-ui-5.tiles.json';
import census1 from '../../../../designs/exports/05-screens-census-1.tiles.json';
import census2 from '../../../../designs/exports/05-screens-census-2.tiles.json';
import census3 from '../../../../designs/exports/05-screens-census-3.tiles.json';
import census4 from '../../../../designs/exports/05-screens-census-4.tiles.json';
import census5 from '../../../../designs/exports/05-screens-census-5.tiles.json';
import census6 from '../../../../designs/exports/05-screens-census-6.tiles.json';
import census7 from '../../../../designs/exports/05-screens-census-7.tiles.json';
import census8 from '../../../../designs/exports/05-screens-census-8.tiles.json';
import census9 from '../../../../designs/exports/05-screens-census-9.tiles.json';
import census10 from '../../../../designs/exports/05-screens-census-10.tiles.json';
import census11 from '../../../../designs/exports/05-screens-census-11.tiles.json';
import census12 from '../../../../designs/exports/05-screens-census-12.tiles.json';
import census13 from '../../../../designs/exports/05-screens-census-13.tiles.json';
import blog1 from '../../../../designs/exports/05-screens-blog-1.tiles.json';
import blog2 from '../../../../designs/exports/05-screens-blog-2.tiles.json';
import manual1 from '../../../../designs/exports/05-screens-manual-1.tiles.json';
import manual2 from '../../../../designs/exports/05-screens-manual-2.tiles.json';
import storybook1 from '../../../../designs/exports/05-screens-storybook-1.tiles.json';

/**
 * The board each variant's tile is drawn on, as `readBoardHomes`
 * (lib/board-homes.ts) folds it off the tile maps: in board order, the first
 * board to draw a key keeps it. Imported rather than read, because a story runs
 * in the browser; `__tests__/screen-samples.test.ts` holds it to the reader, so a
 * board that gains a tile map fails there.
 */
const TILE_MAPS = [
  ['01-atoms-1', atoms1],
  ['01-atoms-2', atoms2],
  ['02-molecules-1', molecules1],
  ['02-molecules-2', molecules2],
  ['02-molecules-3', molecules3],
  ['03-organisms-1', organisms1],
  ['03-organisms-2', organisms2],
  ['03-organisms-3', organisms3],
  ['04-templates', templates],
  ['05-screens-visual-diff-ui-1', screens1],
  ['05-screens-visual-diff-ui-2', screens2],
  ['05-screens-visual-diff-ui-3', screens3],
  ['05-screens-visual-diff-ui-4', screens4],
  ['05-screens-visual-diff-ui-5', screens5],
  ['05-screens-census-1', census1],
  ['05-screens-census-2', census2],
  ['05-screens-census-3', census3],
  ['05-screens-census-4', census4],
  ['05-screens-census-5', census5],
  ['05-screens-census-6', census6],
  ['05-screens-census-7', census7],
  ['05-screens-census-8', census8],
  ['05-screens-census-9', census9],
  ['05-screens-census-10', census10],
  ['05-screens-census-11', census11],
  ['05-screens-census-12', census12],
  ['05-screens-census-13', census13],
  ['05-screens-blog-1', blog1],
  ['05-screens-blog-2', blog2],
  ['05-screens-manual-1', manual1],
  ['05-screens-manual-2', manual2],
  ['05-screens-storybook-1', storybook1],
] as const;

const homes: Record<string, Board> = {};
for (const [board, map] of TILE_MAPS) {
  for (const key of Object.keys(map.tiles)) homes[key] ??= asBoard(board);
}

export const SAMPLE_HOMES: BoardHomes = homes;
