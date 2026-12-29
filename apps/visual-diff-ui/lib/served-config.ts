/**
 * The served repository's boards, read from its `visual-diff.config.json`
 * (scripts/served-config.mjs): which boards the shot view can open, in the picker's
 * order, what each is called there, and which board each tier's tiles are drawn on.
 *
 * Checked at build and inlined as `VISUAL_DIFF_CONFIG`, so the client components
 * that pick and label a board read the same list the designs route confines to. One
 * build per served repository means one config per process.
 */

/** A board stem the served repository lists. Only `isBoard()` makes one, so a stem
 *  typed by hand does not compile — the guarantee the old literal union gave. */
export type Board = string & { readonly __brand: 'Board' };

/** One Storybook entry: see scripts/served-config.mjs for what each field is. */
export interface ServedStorybook {
  filter: string;
  static: string;
  script?: string;
  devPort?: number;
  idPrefixes?: readonly string[];
  viewport?: string;
}

interface ServedConfig {
  differ: string;
  storybooks: readonly ServedStorybook[];
  tierBoards: Readonly<Record<string, string>>;
  boards: readonly { stem: string; label: string }[];
  themeLabels?: Readonly<Record<string, string>>;
}

/** The inlined config. Unset is a bundle built without next.config.mjs, the Vitest
 *  config or Storybook's `viteFinal` — said by name rather than served as a console
 *  with no boards. The build already checked the file, so it is parsed, not re-checked. */
function inlined(value: string | undefined): ServedConfig {
  if (!value)
    throw new Error('VISUAL_DIFF_CONFIG is not set: build through next.config.mjs');

  return JSON.parse(value) as ServedConfig;
}

const config = inlined(process.env.VISUAL_DIFF_CONFIG);

const LABELS: ReadonlyMap<string, string> = new Map(
  config.boards.map(({ stem, label }) => [stem, label]),
);

/** THE ALLOWLIST (D11): a value is a board only when the config lists it. */
export const isBoard = (value: string | null): value is Board =>
  value !== null && LABELS.has(value);

/** Every board, in the order the config lists them: the picker's order. Never
 *  empty — the build refuses a config with no board. */
export const BOARDS = config.boards.map(({ stem }) => stem) as unknown as readonly [
  Board,
  ...Board[],
];

/** A stem the config lists, as a board — for a stem written down where it is
 *  known to be listed (a sample, a test). Throws on any other, so a hand-typed
 *  stem that drifts from the config fails loudly instead of becoming a path. */
export function asBoard(stem: string): Board {
  if (!isBoard(stem))
    throw new Error(`${stem} is not a board visual-diff.config.json lists`);

  return stem;
}

/** How a reader names a board in the picker. */
export const boardLabel = (board: Board): string => LABELS.get(board) ?? board;

/** The stem a tier's tiles are drawn on, or undefined for a tier the config does
 *  not map. A paged board is still that stem (`<stem>-1`, `<stem>-2`, …). */
export const tierStem = (tier: string): string | undefined => config.tierBoards[tier];

/** Whether a board is one a tier's tiles are drawn on — a tier stem, or a page
 *  of one (`<stem>-1`, `<stem>-2`, …) — and so has a tile map to open on. Every
 *  other board (the pages, the flows) has none, and opens whole. */
export const mayHaveTiles = (board: string): boolean =>
  Object.values(config.tierBoards).some(
    (stem) => board === stem || board.startsWith(`${stem}-`),
  );

/** Where the served repository's differ is, relative to its root. Found by path,
 *  never by package name: a child's differ is `@pension/visual-diff`,
 *  `@grm/visual-diff`… (scripts/served-differ.mjs). */
export const DIFFER_DIR: string = config.differ;

/** The Storybooks a capture builds, each by its workspace filter, and where each
 *  build lands, relative to the root. Empty for a repository with none to capture. */
export const STORYBOOK_BUILDS: readonly ServedStorybook[] = config.storybooks;

/** What the run panel calls a review theme: the config's `themeLabels` entry, or
 *  nothing when it names none (inventory C3). */
export const themeLabel = (theme: string): string | undefined =>
  config.themeLabels?.[theme];
