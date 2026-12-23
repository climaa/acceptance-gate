/**
 * The Visual dimension's boards: each design board a workspace owns, checked
 * against what its export and the console need (designs/STANDARD.md, § Exports
 * and sidecars).
 *
 * Read from what the repository commits, never from Pencil: the board files
 * (`designs/<stem>.pen`), the export directory's file names, the console's two
 * board lists (`visual-diff.config.json`'s `boards`, which boards it can open, and
 * the story sample's `TILE_MAPS`, which tile maps it reads) and the Storybook index. `boards:check`
 * fails the gate on a board and its export parting; this reports, per workspace,
 * which board is not yet wired all the way through.
 *
 * A board belongs to one workspace by its stem: the tier boards (`01-` to `04-`)
 * to `packages/ui`, `05-screens-<app>[-N]` and `x-<app>-pages` to `apps/<app>`.
 * Any other board is the repository's, and no workspace lists it.
 */
import type { BoardRow } from '../measurement.ts';
import { storyIdsOf } from './visual.ts';

export { boardComplete, boardMissing } from '../board-checks.ts';

export interface BoardInputs {
  /** Every board's stem, from `designs/<stem>.pen`. */
  stems: readonly string[];
  /** The file names in `designs/exports/`. */
  exported: ReadonlySet<string>;
  /** The boards the console can open (the config's `boards`) and those whose tile map
   *  its story sample reads (`TILE_MAPS`); `null` in a checkout with no console. */
  console: { boards: ReadonlySet<string>; tileMaps: ReadonlySet<string> } | null;
  /** Each tiled board's variant keys, read off its `.tiles.json`. */
  tileKeys: ReadonlyMap<string, readonly string[]>;
  /** Every story id Storybook plans. */
  storyIds: ReadonlySet<string>;
  /** The workspace the tier boards belong to, `packages/ui` when unsaid (`tierBoardsOwner`). */
  tierOwner?: string;
}

/** A tier board, or one of its pages when it outgrew one export (`01-atoms-1`, designs/STANDARD.md, Paging). */
const TIER_BOARD = /^0[1-4]-[a-z]+(?:-\d+)?$/;
const SCREENS_BOARD = /^05-screens-([a-z0-9-]+?)(?:-\d+)?$/;
const PAGES_BOARD = /^x-([a-z0-9-]+)-pages$/;

/**
 * The workspace the tier boards count under: `packages/ui`, whose stories they draw.
 * A child that leaves that one to its parent draws its own components alone, so
 * there they are `packages/ui-extend`'s.
 */
export const tierBoardsOwner = (leftOut: readonly { path: string }[]): string =>
  leftOut.some(({ path }) => path === 'packages/ui')
    ? 'packages/ui-extend'
    : 'packages/ui';

/** The workspace path a board belongs to, or `null` when it is the repository's. */
export function boardOwner(stem: string, tierOwner = 'packages/ui'): string | null {
  if (TIER_BOARD.test(stem)) return tierOwner;
  const app = SCREENS_BOARD.exec(stem)?.[1] ?? PAGES_BOARD.exec(stem)?.[1];
  return app === undefined ? null : `apps/${app}`;
}

const isTiled = (stem: string) => TIER_BOARD.test(stem) || SCREENS_BOARD.test(stem);

/** Every tile on a screens board names a story Storybook plans. */
function screensCounted(stem: string, inputs: BoardInputs): boolean {
  const keys = inputs.tileKeys.get(stem) ?? [];
  const ids = storyIdsOf(keys);
  return ids.size > 0 && [...ids].every((id) => inputs.storyIds.has(id));
}

function boardRow(stem: string, inputs: BoardInputs): BoardRow {
  const tiled = isTiled(stem);
  const tiles = tiled ? inputs.exported.has(`${stem}.tiles.json`) : null;
  return {
    stem,
    png: inputs.exported.has(`${stem}.png`),
    json: inputs.exported.has(`${stem}.json`),
    tiles,
    console:
      inputs.console === null
        ? null
        : inputs.console.boards.has(stem) &&
          (!tiled || inputs.console.tileMaps.has(stem)),
    screens: SCREENS_BOARD.test(stem) ? screensCounted(stem, inputs) : null,
  };
}

/** The boards `workspacePath` owns, by stem, each with its checks. */
export function workspaceBoards(workspacePath: string, inputs: BoardInputs): BoardRow[] {
  return inputs.stems
    .filter((stem) => boardOwner(stem, inputs.tierOwner) === workspacePath)
    .sort()
    .map((stem) => boardRow(stem, inputs));
}

/**
 * The board stems `visual-diff.config.json` lists — the boards the console can open
 * (its `boards[].stem`), kept to those with a `.pen`. A file that is not JSON, or has
 * no board list, lists nothing: the console check then reads as not wired.
 */
export function configStems(source: string, stems: readonly string[]): Set<string> {
  const known = new Set(stems);
  let boards: unknown;
  try {
    boards = (JSON.parse(source) as { boards?: unknown }).boards;
  } catch {
    return new Set();
  }
  if (!Array.isArray(boards)) return new Set();

  return new Set(
    boards
      .map((board: { stem?: unknown }) => board?.stem)
      .filter((stem): stem is string => typeof stem === 'string' && known.has(stem)),
  );
}

/**
 * The board stems one `const <name> = [ … ]` array in a console source lists, as
 * its `'<stem>'` string literals. Read as text because the console's modules import
 * its own aliases and JSON, which the measure step cannot load. Only that array is
 * read: the same module writes stems elsewhere for other reasons. A source with no
 * such array lists nothing.
 */
export function listedStems(
  source: string,
  name: string,
  stems: readonly string[],
): Set<string> {
  const block = new RegExp(`const ${name}\\b[^=]*=\\s*\\[([\\s\\S]*?)\\n\\]`).exec(
    source,
  )?.[1];
  const known = new Set(stems);
  const listed = new Set<string>();
  for (const [, stem] of (block ?? '').matchAll(/'([0-9a-z][a-z0-9-]*)'/g)) {
    if (stem !== undefined && known.has(stem)) listed.add(stem);
  }
  return listed;
}
