// What Visual is read from: the built Storybook, the boards, their tiles and the baselines.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cropToDesignPixels, decodePng, tileDistance } from '@gate/visual-diff/tile';

import { configStems, listedStems, tierBoardsOwner } from '../../lib/collect/boards.ts';
import {
  indexDocs,
  indexStories,
  shotsOf,
  storyIdsOf,
  storyImports,
} from '../../lib/collect/visual.ts';
import { log, readJson, run } from './io.mjs';

export function storybookStories(ctx) {
  log('storybook build (turbo cache)');
  run(ctx, 'pnpm', [
    'turbo',
    'run',
    'build',
    `--filter=${readJson(join(ctx.root, ctx.config.storybook, 'package.json')).name}`,
    '--output-logs=errors-only',
  ]);
  return indexStories(storybookIndex(ctx), ctx.config.storybook);
}

/** The built Storybook's `index.json`. */
const storybookIndex = (ctx) =>
  readJson(join(ctx.root, ctx.config.storybook, 'storybook-static', 'index.json'));

/**
 * The stories a child shares with this repository, which draws their tiles for it
 * (designs/STANDARD.md, § In a child project); none in a checkout with no such list.
 * The boards check asks the child no tile of them, so neither does census.
 */
function sharedStories(ctx) {
  const file = join(ctx.root, 'designs/shared-stories.json');
  return existsSync(file) ? readJson(file).stories : [];
}

export function visualSources(ctx) {
  const tileMaps = ctx.tracked('designs/exports/*.tiles.json').map((file) => ({
    board: file
      .split('/')
      .at(-1)
      .replace(/\.tiles\.json$/, ''),
    keys: Object.keys(readJson(join(ctx.root, file)).tiles),
  }));
  const tileKeys = tileMaps.flatMap((map) => map.keys);
  const boards = new Map(
    tileMaps.flatMap(({ board, keys }) => [...storyIdsOf(keys)].map((id) => [id, board])),
  );
  const baselines = ctx
    .tracked('packages/visual-diff/__baselines__')
    .filter((f) => f.endsWith('.png'));
  const imports = new Map(
    ctx
      .tracked('*.stories.tsx')
      .map((file) => [file, storyImports(file, ctx.readSource(file))]),
  );
  const names = baselines.map((f) => f.split('/').at(-1));
  return {
    tiled: new Set([...storyIdsOf(tileKeys), ...sharedStories(ctx)]),
    boards,
    baselined: storyIdsOf(names),
    baselines,
    links: { docs: indexDocs(storybookIndex(ctx)), shots: shotsOf(names) },
    imports,
  };
}

/**
 * Every baselined variant with a tile, scored against its tile: variant key → the
 * board and how far apart the two draw (lib/collect/tiles.ts). Each board's export
 * is decoded once, and a board with no export is left out. Reads only committed
 * images, so it runs nothing of the checkout.
 */
export function tileScores(ctx, baselines) {
  log('tile distances');
  const exported = (board) =>
    existsSync(join(ctx.root, 'designs/exports', `${board}.png`));
  const tiles = new Map(
    ctx.tracked('designs/exports/*.tiles.json').flatMap((file) => {
      const board = file.slice('designs/exports/'.length, -'.tiles.json'.length);
      // A tile map with no export is the board-incomplete gap's, not a distance.
      if (!exported(board)) return [];
      const map = readJson(join(ctx.root, file));
      return Object.entries(map.tiles).map(([key, rect]) => [
        key,
        { board, rect, scale: map.scale },
      ]);
    }),
  );
  const exports = new Map();
  const exportOf = (board) => {
    if (!exports.has(board))
      exports.set(
        board,
        decodePng(readFileSync(join(ctx.root, 'designs/exports', `${board}.png`))),
      );
    return exports.get(board);
  };
  const scores = new Map();
  for (const file of baselines) {
    const key = file
      .split('/')
      .at(-1)
      .replace(/\.png$/, '');
    const tile = tiles.get(key);
    if (!tile) continue;
    const drawn = cropToDesignPixels(exportOf(tile.board), tile.rect, tile.scale);
    const { distance, sizeDelta } = tileDistance(
      drawn,
      decodePng(readFileSync(join(ctx.root, file))),
    );
    scores.set(key, { board: tile.board, distance, sizeDelta });
  }
  return scores;
}

/** The console's two board lists: the boards it opens, from the served repository's
 *  config, and the story sample's tile maps, read as text. `null` in a checkout with
 *  no console. */
const CONSOLE_BOARDS = 'visual-diff.config.json';

const CONSOLE_TILE_MAPS = 'apps/visual-diff-ui/app/_screens/board-sample.ts';

export function boardInputs(ctx, stories, leftOut) {
  const stems = ctx
    .tracked('designs/*.pen')
    .map((file) => file.slice('designs/'.length, -'.pen'.length))
    .filter((stem) => !stem.includes('/') && !stem.endsWith('.lib'));
  const exported = new Set(
    ctx.tracked('designs/exports').map((file) => file.slice('designs/exports/'.length)),
  );
  const tileKeys = new Map(
    [...exported]
      .filter((name) => name.endsWith('.tiles.json'))
      .map((name) => [
        name.slice(0, -'.tiles.json'.length),
        Object.keys(readJson(join(ctx.root, 'designs/exports', name)).tiles),
      ]),
  );
  const source = (file) =>
    existsSync(join(ctx.root, file)) ? ctx.readSource(file) : null;
  const boards = source(CONSOLE_BOARDS);
  const tileMaps = source(CONSOLE_TILE_MAPS);
  return {
    stems,
    exported,
    tileKeys,
    storyIds: new Set(stories.map((story) => story.id)),
    tierOwner: tierBoardsOwner(leftOut),
    console:
      boards === null || tileMaps === null
        ? null
        : {
            boards: configStems(boards, stems),
            tileMaps: listedStems(tileMaps, 'TILE_MAPS', stems),
          },
  };
}

/** What a stage the plan turns off leaves for the stages after it. */
export const NO_SOURCES = {
  tiled: new Set(),
  boards: new Map(),
  baselined: new Set(),
  baselines: [],
  links: { docs: new Set(), shots: new Map() },
  imports: new Map(),
};
