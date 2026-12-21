// The raw colours and sizes a board's tiles hold where a variable belongs.

/** The sizes Pencil can bind to a variable. Width and height it cannot, so they carry
 *  their token in the node's name (designs/STANDARD.md § Sizes). */
const SIZE_PROPS = [
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'gap',
  'padding',
  'cornerRadius',
  'strokeWidth',
];
const TILE_ROOT = /^Drawing\b/;
const isVariable = (value) => typeof value === 'string' && value.startsWith('$');
const isTransparent = (value) => value.toUpperCase() === '#00000000';
/** One size, a `[t, r, b, l]`-style list or a per-side object, as its values. */
const sizeValues = (value) =>
  value !== null && typeof value === 'object' ? Object.values(value) : [value];
const tagged = (node, tag) => (node.context ?? '').includes(`${tag}:`);

/**
 * Whether a project's size scale is on its boards: 00-foundations declares it as
 * number variables. Until it does, the size rule asks nothing of its boards.
 *
 * @param {Record<string, { type?: string }> | undefined} variables  00's variables.
 */
export const sizeScaleDeclared = (variables) =>
  Object.values(variables ?? {}).some((variable) => variable.type === 'number');

/**
 * How many raw values a board's tiles hold, by what became of them: named as a
 * problem (`colour`, `size`), let through by a tag (`exempt`), or the board's paper
 * (`chrome`). The `--rules-only` line prints these.
 *
 * @typedef {{ colour: number, size: number, exempt: number, chrome: number }} Tally
 */

/** @returns {Tally} */
const emptyTally = () => ({ colour: 0, size: 0, exempt: 0, chrome: 0 });

/** A node's raw fill and stroke. A drawing's own card (the tile root) and its "home"
 *  chip are the board's paper, which no theme ref ever resolves.
 *  @param {Tally} tally */
function rawColours(node, root, where, tally) {
  const raw = ['fill', 'stroke'].filter((prop) => {
    const value = node[prop];
    return typeof value === 'string' && !isVariable(value) && !isTransparent(value);
  });
  if (tagged(node, 'colour-exempt')) {
    tally.exempt += raw.length;
    return [];
  }
  if (node === root || ['home', 'h'].includes(node.name)) {
    tally.chrome += raw.length;
    return [];
  }
  tally.colour += raw.length;
  return raw.map(
    (prop) =>
      `${where} has a raw ${prop} ${node[prop]}: use a variable, or tag the node colour-exempt: <reason>`,
  );
}

/** A node's raw sizes. Zero is no size at all, so it passes.
 *  @param {Tally} tally */
function rawSizes(node, where, tally) {
  const raw = SIZE_PROPS.filter(
    (prop) =>
      prop in node &&
      !sizeValues(node[prop]).every((value) => value === 0 || isVariable(value)),
  );
  if (tagged(node, 'size-exempt')) {
    tally.exempt += raw.length;
    return [];
  }
  tally.size += raw.length;
  return raw.map(
    (prop) =>
      `${where} has a raw ${prop} ${JSON.stringify(node[prop])}: use a size variable, or tag the node size-exempt: <reason>`,
  );
}

/** The raw colours and sizes in one tile (or `Drawing …` frame), as sentences.
 *  @param {Tally} tally */
function rawInTile(stem, root, sizes, tally) {
  const visit = (node) => {
    const where = `${stem} › ${root.name} › ${node.name ?? node.id}`;
    return [
      ...rawColours(node, root, where, tally),
      ...(sizes ? rawSizes(node, where, tally) : []),
      ...(node.children ?? []).flatMap(visit),
    ];
  };
  return visit(root);
}

/**
 * Every raw colour inside a tile, and every raw size once the project's size scale
 * is on its boards (designs/STANDARD.md § Colour, § Sizes). A tile is a reusable
 * frame; a `Drawing …` frame on a project board is held to the same rule.
 *
 * @param {{ children?: unknown[] }} document  One board file.
 * @param {string} stem
 * @param {{ sizes: boolean }} rules  Whether sizes are checked (sizeScaleDeclared).
 * @returns {string[]}
 */
export function rawValueProblems(document, stem, { sizes }) {
  return rawValueReport(document, stem, { sizes }).problems;
}

/**
 * `rawValueProblems`, with the tally of every raw value it met.
 *
 * @param {{ children?: unknown[] }} document  One board file.
 * @param {string} stem
 * @param {{ sizes: boolean }} rules
 * @returns {{ problems: string[], tally: Tally }}
 */
export function rawValueReport(document, stem, { sizes }) {
  const roots = [];
  const find = (node) => {
    if (node.reusable || TILE_ROOT.test(node.name ?? '')) roots.push(node);
    else for (const child of node.children ?? []) find(child);
  };
  for (const node of document.children ?? []) find(node);
  const tally = emptyTally();
  const problems = roots.flatMap((root) => rawInTile(stem, root, sizes, tally));
  return { problems, tally };
}
