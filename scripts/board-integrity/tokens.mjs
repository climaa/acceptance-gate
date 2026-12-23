// 00-foundations' colour variables against packages/ui-extend/src/tokens.css, by role and theme.
import { VARIABLES_SOURCE } from './board-file.mjs';
import {
  RULE_NAMES,
  ROLE,
  boardColour,
  oneForm,
  resolved,
  roleNames,
  sheetThemes,
} from './sheet.mjs';

const SOURCE = `${VARIABLES_SOURCE}.pen`;
const LISTED = 'ONE_SIDED_COLOURS (scripts/board-integrity/tokens.mjs)';

const PAGE_FURNITURE =
  'the board page itself, drawn around the tiles and the same in both themes; no component wears it';

/**
 * The colours only one side has, each with its reason: a board variable no CSS role
 * answers to, or a CSS role no board declares. A name stops belonging here the day
 * both sides have it, or neither, and the check says so.
 */
const ONE_SIDED_COLOURS = {
  paper: `${PAGE_FURNITURE}: its ground`,
  ink: `${PAGE_FURNITURE}: its titles`,
  'ink-muted': `${PAGE_FURNITURE}: its notes and labels`,
  'note-border': `${PAGE_FURNITURE}: the outline of a flow, a note or a console piece`,
  marker: `${PAGE_FURNITURE}: a kicker, or a question left for the reader`,
  'dialog-scrim':
    'the dimming behind a dialog, dark in both themes: Dialog.css takes --color-text in light and --color-text-inverted in dark, and one variable cannot name two roles',
};

/** Names only one side has and nothing states, then stated names that stopped being true.
 *  @param {Set<string>} board @param {Set<string>} sheet
 *  @param {Readonly<Record<string, string>>} oneSided */
function nameProblems(board, sheet, oneSided) {
  const stated = Object.keys(oneSided);
  const unstated = (/** @type {Set<string>} */ names, /** @type {Set<string>} */ other) =>
    [...names].filter((name) => !other.has(name) && !stated.includes(name));

  return [
    ...unstated(board, sheet).map(
      (name) =>
        `${SOURCE} declares the colour ${name}, but tokens.css has no ${ROLE}${name}: take it out, or state why in ${LISTED}`,
    ),
    ...unstated(sheet, board).map(
      (name) =>
        `tokens.css has ${ROLE}${name}, but ${SOURCE} declares no colour ${name}: add it, or state why in ${LISTED}`,
    ),
    ...stated
      .filter((name) => board.has(name) === sheet.has(name))
      .map(
        (name) =>
          `ONE_SIDED_COLOURS states ${name}, but ${
            board.has(name)
              ? `both ${SOURCE} and tokens.css have it`
              : `neither ${SOURCE} nor tokens.css has it`
          }: strike it off`,
      ),
  ];
}

/**
 * Every colour variable of 00-foundations against its role in `tokens.css`: `bg` is
 * `--color-bg`, in light and in dark. The other boards are held to 00-foundations by
 * `variableProblems`, so this one comparison covers them all.
 *
 * @param {Record<string, any> | undefined} variables  00-foundations' variables, or
 *   undefined when the file is missing or unreadable, which other rules name.
 * @param {string} css  tokens.css, as text.
 * @param {Readonly<Record<string, string>>} [oneSided]
 * @returns {string[]}
 */
export function tokenProblems(variables, css, oneSided = ONE_SIDED_COLOURS) {
  if (variables === undefined) return [];

  const { missing, themes } = sheetThemes(css);
  if (themes === null) {
    return missing.map(
      (mode) => `tokens.css has no ${RULE_NAMES[mode]} rule to compare with`,
    );
  }

  const board = new Set(
    Object.keys(variables).filter((name) => variables[name].type === 'color'),
  );
  const sheet = roleNames(themes.dark);

  const drifted = [...board]
    .filter((name) => sheet.has(name))
    .flatMap((name) =>
      Object.entries(themes).flatMap(([mode, declarations]) => {
        const drawn = oneForm(boardColour(variables[name], mode) ?? 'missing');
        const shipped = oneForm(resolved(declarations, ROLE + name) ?? 'unresolved');
        return drawn === shipped
          ? []
          : [
              `${SOURCE}: ${name} is ${drawn} in ${mode}, but tokens.css says ${ROLE}${name} is ${shipped}`,
            ];
      }),
    );

  return [...drifted, ...nameProblems(board, sheet, oneSided)];
}
