// How the boards read the token sheet (project.mjs's `TOKEN_SHEET`, tokens.css in every
// message) and their own colour variables.
// The `boards` check (tokens.mjs) and `boards:sync` (scripts/pen/sync-variables.mjs) both
// read through here, so the one that writes a colour and the one that judges it agree on
// what the sheet says. Their tests pin literal colours, so a fault here is still seen.
import { BASE_THEME } from './project.mjs';

/** The prefix of a colour role: the board variable `bg` answers to `--color-bg`. */
export const ROLE = '--color-';

/** The rule each theme is written in. Dark is laid over light, as the cascade does. */
const THEME_RULES = {
  light: /:root\s*\{([^}]*)\}/g,
  dark: /\[data-theme=['"]dark['"]\]\s*\{([^}]*)\}/g,
};
export const RULE_NAMES = { light: ':root', dark: "[data-theme='dark']" };

/** @param {string} css @param {RegExp} rule  @returns {Map<string, string>} */
function declarationsIn(css, rule) {
  const blocks = [...css.matchAll(rule)].map(([, block]) => block);
  return new Map(
    [...blocks.join('\n').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
      ([, name, value]) => [name, value.trim()],
    ),
  );
}

/**
 * The custom properties each theme declares, comments removed, dark laid over light;
 * `missing` names each theme whose rule the sheet lacks, and then `themes` is null.
 *
 * @param {string} css  tokens.css, as text.
 * @returns {{ missing: Array<'light' | 'dark'>, themes: { light: Map<string, string>, dark: Map<string, string> } | null }}
 */
export function sheetThemes(css) {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const light = declarationsIn(rules, THEME_RULES.light);
  const dark = declarationsIn(rules, THEME_RULES.dark);
  const missing = /** @type {Array<'light' | 'dark'>} */ (
    Object.entries({ light, dark })
      .filter(([, found]) => found.size === 0)
      .map(([mode]) => mode)
  );
  return missing.length > 0
    ? { missing, themes: null }
    : { missing, themes: { light, dark: new Map([...light, ...dark]) } };
}

/** The colour names the sheet has a role for: `bg` for `--color-bg`.
 *  @param {Map<string, string>} declarations */
export const roleNames = (declarations) =>
  new Set(
    [...declarations.keys()]
      .filter((name) => name.startsWith(ROLE))
      .map((name) => name.slice(ROLE.length)),
  );

/** Follows `var(--x)` to a literal; undefined when it leads nowhere or round in a ring.
 *  @param {Map<string, string>} declarations @param {string} name */
export function resolved(declarations, name) {
  const seen = new Set();
  let value = declarations.get(name);
  for (;;) {
    const reference = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value ?? '')?.[1];
    if (reference === undefined) return value;
    if (seen.has(reference)) return undefined;
    seen.add(reference);
    value = declarations.get(reference);
  }
}

const hexPair = (/** @type {number} */ channel) =>
  Math.round(channel).toString(16).padStart(2, '0');

/** One form for a colour, `#rrggbb` or `#rrggbbaa` in lower case, so neither case nor
 *  the way an alpha is written reads as drift. Any other notation is kept as written:
 *  it matches nothing, and the problem shows it.
 *  @param {string} colour */
export function oneForm(colour) {
  const text = colour.trim().toLowerCase();
  const rgb =
    /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[/,]\s*([\d.]+)(%?))?\s*\)$/.exec(text);
  const hex = rgb
    ? `#${[rgb[1], rgb[2], rgb[3]].map(Number).map(hexPair).join('')}` +
      (rgb[4] ? hexPair((Number(rgb[4]) / (rgb[5] ? 100 : 1)) * 255) : '')
    : text.replace(/^#([\da-f]{3,4})$/, (_, short) => `#${short.replace(/./g, '$&$&')}`);

  return /^#[\da-f]{6}ff$/.test(hex) ? hex.slice(0, 7) : hex;
}

/** Whether a colour in one form is a hex a board can be given. */
export const isHex = (/** @type {string} */ colour) =>
  /^#[\da-f]{6}([\da-f]{2})?$/.test(colour);

/** @typedef {{ value: string, theme?: Record<string, string> }} ThemedValue */

/** Whether a board entry speaks for this repository in `mode`: one for another look, or
 *  another palette, is another project's. An axis it does not name, it speaks for all of.
 *  @param {ThemedValue} entry @param {string} mode
 *  @param {Readonly<Record<string, string>>} [base] */
export const fitsOwn = ({ theme }, mode, base = BASE_THEME) =>
  Object.entries({ ...base, mode }).every(
    ([axis, name]) => (theme?.[axis] ?? name) === name,
  );

/** What a variable is in one mode, under this repository's own theme: the last entry
 *  that fits wins, as in Pencil.
 *  @param {{ value: string | ThemedValue[] }} variable
 *  @param {string} mode @param {Readonly<Record<string, string>>} [base] */
export function boardColour({ value }, mode, base = BASE_THEME) {
  if (!Array.isArray(value)) return value;
  return value.findLast((entry) => fitsOwn(entry, mode, base))?.value;
}
