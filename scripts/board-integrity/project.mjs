// @ts-check
//
// What this repository tells the boards check about its boards. `scripts/` is core:
// every repository of the family keeps the same copy, and this is the one file of
// `scripts/board-integrity` that is each repository's own. A value belongs here only
// when two repositories answer it differently.

/** The sheet whose `--color-*` roles 00-foundations' colours mirror, from the root. */
export const TOKEN_SHEET = 'packages/ui-extend/src/tokens.css';

/**
 * Which value of a themed variable is this repository's, on every theme axis but
 * `mode`: a file that also carries another project's look, or a second palette, names
 * its own here. An axis left out is not read.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const BASE_THEME = { look: 'parent' };

/** What a board writes before a role's name: with `color-`, the variable `color-bg` is
 *  the role `--color-bg`; with nothing, `bg` is. */
export const COLOUR_PREFIX = '';

/**
 * Whether a raw size in a tile is a problem, as a raw colour always is
 * (designs/STANDARD.md § Sizes). On once 00-foundations declares the size scale as
 * number variables and the tiles are bound to it; stated, never guessed from the
 * variables, because a project may declare the scale long before its tiles use it.
 */
export const HOLD_SIZES = false;

const PAGE_FURNITURE =
  'the board page itself, drawn around the tiles and the same in both themes; no component wears it';

/**
 * The colours only one side has, each with its reason: a board variable no CSS role
 * answers to, or a CSS role no board declares. A name stops belonging here the day
 * both sides have it, or neither, and the check says so.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const ONE_SIDED_COLOURS = {
  paper: `${PAGE_FURNITURE}: its ground`,
  ink: `${PAGE_FURNITURE}: its titles`,
  'ink-muted': `${PAGE_FURNITURE}: its notes and labels`,
  'note-border': `${PAGE_FURNITURE}: the outline of a flow, a note or a console piece`,
  marker: `${PAGE_FURNITURE}: a kicker, or a question left for the reader`,
  'dialog-scrim':
    'the dimming behind a dialog, dark in both themes: Dialog.css takes --color-text in light and --color-text-inverted in dark, and one variable cannot name two roles',
};
