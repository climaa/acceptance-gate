// 00-foundations.pen's shared colours, written from their roles in tokens.css: the first
// step of `pnpm boards:sync`, before the copy to every other board.
//
// It reads the sheet through scripts/board-integrity/sheet.mjs, as the `boards` check
// does, so what it writes is what the check holds the board to. Only the repository's
// own look is written: a child's own entries are never written and keep their place,
// and a colour a child has no entry for follows the parent's, as a hand edit would make
// it. A name only one side has is left alone; ONE_SIDED_COLOURS rules on it.
import {
  ROLE,
  boardColour,
  fitsParent,
  isHex,
  oneForm,
  resolved,
  roleNames,
  sheetThemes,
} from '../board-integrity/sheet.mjs';

const MODES = /** @type {const} */ (['light', 'dark']);

/** @typedef {import('../board-integrity/sheet.mjs').ThemedValue} ThemedValue */
/** @typedef {{ type?: string, value: string | ThemedValue[], [key: string]: unknown }} Variable */
/** @typedef {Partial<Record<'light' | 'dark', string>>} Targets */

/**
 * Where `mode`'s colour is written: the entry that speaks for it now, unless the other
 * mode reads the same entry and wants another colour from it; then -1, and a new entry
 * for the mode is added after the others, where it wins.
 *
 * @param {Record<string, number>} picks @param {Targets} targets
 * @param {'light' | 'dark'} mode */
function slotFor(picks, targets, mode) {
  const other = mode === 'light' ? 'dark' : 'light';
  const shared = picks[other] === picks[mode] && targets[other] !== targets[mode];
  return shared ? -1 : picks[mode];
}

/**
 * `variable` with each mode set to the colour `targets` gives it, in the boards' form
 * (hex in capitals), or null when it already has them. A mode with no target is left
 * as it is, and so is a difference of case or of the way an alpha is written.
 *
 * @param {Variable} variable
 * @param {Targets} targets  Each mode's colour, in one form; absent where the sheet
 *   gives none a board can take.
 * @param {boolean} lookAxis  Whether the document's themes have a `look`: a new entry
 *   then names the parent look, so it never speaks for a child.
 * @returns {{ variable: Variable, changes: string[] } | null}
 */
export function recoloured(variable, targets, lookAxis) {
  const drawn = (/** @type {string} */ mode) =>
    oneForm(boardColour(variable, mode) ?? 'missing');
  const due = MODES.filter((mode) => targets[mode] && drawn(mode) !== targets[mode]);
  if (due.length === 0) return null;

  const entries = Array.isArray(variable.value)
    ? variable.value
    : [{ value: variable.value }];
  const picks = Object.fromEntries(
    MODES.map((mode) => [
      mode,
      entries.findLastIndex((entry) => fitsParent(entry, mode)),
    ]),
  );
  const next = [...entries];
  for (const mode of due) {
    const value = /** @type {string} */ (targets[mode]).toUpperCase();
    const at = slotFor(picks, targets, mode);
    if (at === -1)
      next.push({ value, theme: lookAxis ? { mode, look: 'parent' } : { mode } });
    else next[at] = { ...next[at], value };
  }

  return {
    variable: {
      ...variable,
      value: Array.isArray(variable.value) || next.length > 1 ? next : next[0].value,
    },
    changes: due.map((mode) => `in ${mode}, ${drawn(mode)} → ${targets[mode]}`),
  };
}

/** Each mode's colour for `name` in the sheet, in one form, where it is a hex.
 *  @param {{ light: Map<string, string>, dark: Map<string, string> }} themes
 *  @param {string} name @returns {Targets} */
function targetsOf(themes, name) {
  return Object.fromEntries(
    MODES.flatMap((mode) => {
      const colour = oneForm(resolved(themes[mode], ROLE + name) ?? '');
      return isHex(colour) ? [[mode, colour]] : [];
    }),
  );
}

/**
 * `source` with every colour both it and the sheet have set from its role, light and
 * dark, and one line per colour changed; `document` is null when nothing changes. A
 * sheet the check cannot read changes nothing: the check names it.
 *
 * @param {{ themes?: { look?: unknown }, variables?: Record<string, Variable>, [key: string]: unknown }} source
 *   00-foundations.pen, parsed.
 * @param {string} css  tokens.css, as text.
 * @returns {{ document: object | null, changes: string[] }}
 */
export function sheetColours(source, css) {
  const { themes } = sheetThemes(css);
  if (themes === null || !source.variables) return { document: null, changes: [] };

  const sheet = roleNames(themes.dark);
  const lookAxis = Array.isArray(source.themes?.look);
  const variables = { ...source.variables };
  const changes = [];
  for (const [name, variable] of Object.entries(source.variables)) {
    if (variable.type !== 'color' || !sheet.has(name)) continue;
    const written = recoloured(variable, targetsOf(themes, name), lookAxis);
    if (written === null) continue;
    variables[name] = written.variable;
    changes.push(...written.changes.map((change) => `${name} ${change}`));
  }
  return changes.length > 0
    ? { document: { ...source, variables }, changes }
    : { document: null, changes };
}
