// 00-foundations' colour variables against packages/ui-extend/src/tokens.css, by role and theme.
import { VARIABLES_SOURCE } from './board-file.mjs';

const SOURCE = `${VARIABLES_SOURCE}.pen`;
const ROLE = '--color-';
const LISTED = 'ONE_SIDED_COLOURS (scripts/board-integrity/tokens.mjs)';

/** The rule each theme is written in. Dark is laid over light, as the cascade does. */
const THEME_RULES = {
  light: /:root\s*\{([^}]*)\}/g,
  dark: /\[data-theme=['"]dark['"]\]\s*\{([^}]*)\}/g,
};
const RULE_NAMES = { light: ':root', dark: "[data-theme='dark']" };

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

/** @param {string} css @param {RegExp} rule  @returns {Map<string, string>} */
function declarationsIn(css, rule) {
  const blocks = [...css.matchAll(rule)].map(([, block]) => block);
  return new Map(
    [...blocks.join('\n').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
      ([, name, value]) => [name, value.trim()],
    ),
  );
}

/** Follows `var(--x)` to a literal; undefined when it leads nowhere or round in a ring.
 *  @param {Map<string, string>} declarations @param {string} name */
function resolved(declarations, name) {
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
function oneForm(colour) {
  const text = colour.trim().toLowerCase();
  const rgb =
    /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[/,]\s*([\d.]+)(%?))?\s*\)$/.exec(text);
  const hex = rgb
    ? `#${[rgb[1], rgb[2], rgb[3]].map(Number).map(hexPair).join('')}` +
      (rgb[4] ? hexPair((Number(rgb[4]) / (rgb[5] ? 100 : 1)) * 255) : '')
    : text.replace(/^#([\da-f]{3,4})$/, (_, short) => `#${short.replace(/./g, '$&$&')}`);

  return /^#[\da-f]{6}ff$/.test(hex) ? hex.slice(0, 7) : hex;
}

/** What a variable is in one mode, under this repository's own look: an entry for
 *  another look is a child's, and the last entry that fits wins, as in Pencil.
 *  @param {{ value: string | Array<{ value: string, theme?: { mode?: string, look?: string } }> }} variable
 *  @param {string} mode */
function boardColour({ value }, mode) {
  if (!Array.isArray(value)) return value;
  return value.findLast(
    ({ theme }) =>
      (theme?.mode ?? mode) === mode && (theme?.look ?? 'parent') === 'parent',
  )?.value;
}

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

  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const light = declarationsIn(rules, THEME_RULES.light);
  const dark = declarationsIn(rules, THEME_RULES.dark);
  const missing = Object.entries({ light, dark }).filter(([, found]) => found.size === 0);
  if (missing.length > 0) {
    return missing.map(
      ([mode]) => `tokens.css has no ${RULE_NAMES[mode]} rule to compare with`,
    );
  }

  const themes = { light, dark: new Map([...light, ...dark]) };
  const board = new Set(
    Object.keys(variables).filter((name) => variables[name].type === 'color'),
  );
  const sheet = new Set(
    [...themes.dark.keys()]
      .filter((name) => name.startsWith(ROLE))
      .map((name) => name.slice(ROLE.length)),
  );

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
