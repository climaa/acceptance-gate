// What one board file holds, and whether its variables are still 00-foundations'.
import { createHash } from 'node:crypto';
import { TIER_BOARDS } from './join.mjs';

/** The board whose variables every other board's are held to. */
export const VARIABLES_SOURCE = '00-foundations';

const BOARD_FRAME = /^(\d\d-[a-z0-9-]+|x-[a-z0-9-]+) — /;

/** A tile's name starts with the tier it belongs to: any tier that has a board. */
const TILE_NAME = new RegExp(`^(${Object.keys(TIER_BOARDS).join('|')})__`);

/** A `<name>.lib.pen` is a component library the boards import: it draws no board and
 *  has no export, but its variables are held to the source like any board's. */
export const isLibrary = (stem) => stem.endsWith('.lib');

/** JSON with every object's keys sorted, so the same value always prints the same. */
const canonical = (value) =>
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value && typeof value === 'object'
      ? `{${Object.keys(value)
          .sort()
          .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
          .join(',')}}`
      : JSON.stringify(value);

/** Every node under `node` whose name starts like a variant key, without descending
 *  into one: a tile's own children are its drawing, not more tiles. */
function tileNamesUnder(node) {
  return (node.children ?? []).flatMap((child) =>
    TILE_NAME.test(child.name ?? '') ? [child.name] : tileNamesUnder(child),
  );
}

/** The nodes a board file holds at its top: since Pen's document version 2.26 a
 *  saved file wraps them in pages, so a page stands for its children. A 2.25 file,
 *  with no page, reads as it always did.
 *  @param {{ children?: Array<{ type?: string, children?: unknown[] }> }} document */
function topLevel(document) {
  return (document.children ?? []).flatMap((node) =>
    node.type === 'page' ? (node.children ?? []) : [node],
  );
}

/**
 * What one board file holds, read straight off the document: a `.pen` is plain JSON
 * (apps/storybook/__tests__/design-source.test.ts pins that), so the drawing itself
 * is checked rather than an export's account of it.
 *
 * @param {{ children?: unknown[], themes?: unknown, variables?: unknown }} document
 * @param {string} stem  The file's stem, which its one board frame must carry.
 * @returns {{ problems: string[], tileNames: string[], fingerprint: string }}
 */
export function readBoard(document, stem) {
  const frames = topLevel(document).filter((node) => BOARD_FRAME.test(node.name ?? ''));
  const stems = frames.map((node) => BOARD_FRAME.exec(node.name)[1]);
  const problems =
    isLibrary(stem) || (stems.length === 1 && stems[0] === stem)
      ? []
      : [
          `designs/${stem}.pen must hold one board, named "${stem} — <title>"; it holds ${
            stems.length === 0 ? 'none' : stems.join(', ')
          }`,
        ];
  const fingerprint = createHash('sha256')
    .update(canonical({ themes: document.themes, variables: document.variables }))
    .digest('hex')
    .slice(0, 12);

  return { problems, tileNames: frames.flatMap(tileNamesUnder), fingerprint };
}

/**
 * Every board file's variables and themes against the source board's. Each board file
 * carries its own copy rather than importing a library's, whose variables resolve on
 * the library's own theme axis (designs/STANDARD.md), and a copy that differs from
 * 00-foundations' has drifted.
 *
 * @param {Readonly<Record<string, string>>} fingerprints  By board stem.
 * @returns {string[]}
 */
export function variableProblems(fingerprints) {
  const source = fingerprints[VARIABLES_SOURCE];
  if (source === undefined) {
    return [`designs/${VARIABLES_SOURCE}.pen is missing: it is the variables' source`];
  }

  return Object.entries(fingerprints)
    .filter(([, fingerprint]) => fingerprint !== source)
    .map(
      ([stem]) =>
        `${stem}.pen's variables differ from ${VARIABLES_SOURCE}.pen's: run \`pnpm boards:sync\``,
    );
}
