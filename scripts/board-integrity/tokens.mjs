// 00-foundations' colour variables against the token sheet (project.mjs's
// `TOKEN_SHEET`, tokens.css in every message), by role and theme.
import { VARIABLES_SOURCE } from './board-file.mjs';
import { BASE_THEME, COLOUR_PREFIX, ONE_SIDED_COLOURS } from './project.mjs';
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
const LISTED = 'ONE_SIDED_COLOURS (scripts/board-integrity/project.mjs)';

/** Names only one side has and nothing states, then stated names that stopped being true.
 *  @param {Set<string>} board @param {Set<string>} sheet
 *  @param {Readonly<Record<string, string>>} oneSided
 *  @param {(name: string) => string} written @param {string} prefix */
function nameProblems(board, sheet, oneSided, written, prefix) {
  const stated = Object.keys(oneSided);
  const unstated = (/** @type {Set<string>} */ names, /** @type {Set<string>} */ other) =>
    [...names].filter((name) => !other.has(name) && !stated.includes(name));

  return [
    ...unstated(board, sheet).map(
      (name) =>
        `${SOURCE} declares the colour ${written(name)}, but tokens.css has no ${ROLE}${name}: take it out, or state why in ${LISTED}`,
    ),
    ...unstated(sheet, board).map(
      (name) =>
        `tokens.css has ${ROLE}${name}, but ${SOURCE} declares no colour ${prefix}${name}: add it, or state why in ${LISTED}`,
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
 * @param {{ oneSided?: Readonly<Record<string, string>>,
 *           base?: Readonly<Record<string, string>>, prefix?: string }} [project]
 * @returns {string[]}
 */
export function tokenProblems(
  variables,
  css,
  { oneSided = ONE_SIDED_COLOURS, base = BASE_THEME, prefix = COLOUR_PREFIX } = {},
) {
  if (variables === undefined) return [];

  const { missing, themes } = sheetThemes(css);
  if (themes === null) {
    return missing.map(
      (mode) => `tokens.css has no ${RULE_NAMES[mode]} rule to compare with`,
    );
  }

  const board = new Set(
    Object.keys(variables)
      .filter((name) => variables[name].type === 'color')
      .map((name) => (name.startsWith(prefix) ? name.slice(prefix.length) : name)),
  );
  const sheet = roleNames(themes.dark);

  /** A role as the board writes it: page furniture carries no prefix. */
  const written = (/** @type {string} */ name) =>
    prefix + name in variables ? prefix + name : name;

  const drifted = [...board]
    .filter((name) => sheet.has(name))
    .flatMap((name) =>
      Object.entries(themes).flatMap(([mode, declarations]) => {
        const drawn = oneForm(
          boardColour(variables[written(name)], mode, base) ?? 'missing',
        );
        const shipped = oneForm(resolved(declarations, ROLE + name) ?? 'unresolved');
        return drawn === shipped
          ? []
          : [
              `${SOURCE}: ${written(name)} is ${drawn} in ${mode}, but tokens.css says ${ROLE}${name} is ${shipped}`,
            ];
      }),
    );

  return [...drifted, ...nameProblems(board, sheet, oneSided, written, prefix)];
}
