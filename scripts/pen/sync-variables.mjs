// Writes 00-foundations.pen's shared colours from tokens.css, then copies its variables
// and themes into every other board file, so a colour is changed in the sheet and
// carried to the boards by a command rather than by hand.
//
//   pnpm boards:sync            write every board whose colours or copy differ
//   pnpm boards:sync --check    write nothing; exit 1 naming each colour and board that differs
//
// The first step sets each colour both 00-foundations.pen and tokens.css have from its
// `--color-*` role, light and dark, in the parent look only (./sheet-colours.mjs). It
// does not export: a recoloured board still has to be exported again.
//
// Every board carries its own copy on purpose (designs/STANDARD.md § Variables are
// copied, not imported), and the `boards` check fails on a copy that differs from the
// source's. A `.pen` is plain JSON, so each file is read and rewritten directly: only
// its `themes` and `variables` change, every other key keeps its value and its place,
// and a board whose copy already matches is not written at all. Pen.app writes an open
// document back over the file, so the real designs/ is refused while Pen is running.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TOKENS, VARIABLES_SOURCE, readBoard } from '../board-scale-integrity.mjs';
import { sheetColours } from './sheet-colours.mjs';

const DESIGNS = resolve(dirname(fileURLToPath(import.meta.url)), '../../designs');
const USAGE = 'usage: node scripts/pen/sync-variables.mjs [--check] [--designs <dir>]';

/** @typedef {{ themes?: unknown, variables?: unknown, [key: string]: unknown }} PenDocument */

/** The fingerprint the `boards` check compares: key order does not count. */
const fingerprintOf = (/** @type {PenDocument} */ document) =>
  readBoard(document, VARIABLES_SOURCE).fingerprint;

/**
 * `document` carrying `source`'s variables and themes, or null when it already does.
 * A key the source lacks is dropped rather than left as a stale copy.
 *
 * @param {PenDocument} source  00-foundations.pen, parsed.
 * @param {PenDocument} document  Another board file, parsed.
 * @returns {PenDocument | null}
 */
export function syncedDocument(source, document) {
  if (fingerprintOf(document) === fingerprintOf(source)) return null;

  const synced = { ...document, themes: source.themes, variables: source.variables };
  if (source.themes === undefined) delete synced.themes;
  if (source.variables === undefined) delete synced.variables;
  return synced;
}

/** `document` as Pen lays it out, ending as `text` did: with a newline, or without. */
const penText = (/** @type {unknown} */ document, /** @type {string} */ text) =>
  JSON.stringify(document, null, 2) + (text.endsWith('\n') ? '\n' : '');

/**
 * The colours of the source that differ from `css`, one line each, then every other
 * board file whose copy differs from the source's as the first step leaves it, by
 * stem, sorted. Each one is rewritten unless `check` is set; with no `css` the first
 * step is skipped. A file keeps Pen's two-space layout and its trailing newline, or
 * the lack of one.
 *
 * @param {string} designs  The directory holding the `.pen` files.
 * @param {{ check?: boolean, css?: string }} [options]  `css` is tokens.css, as text.
 * @returns {{ colours: string[], boards: string[] }}
 */
export function syncVariables(designs, { check = false, css } = {}) {
  const read = (/** @type {string} */ name) => readFileSync(join(designs, name), 'utf8');
  const sourceName = `${VARIABLES_SOURCE}.pen`;
  const sourceText = read(sourceName);
  const fromSheet =
    css === undefined
      ? { document: null, changes: [] }
      : sheetColours(JSON.parse(sourceText), css);
  const source = fromSheet.document ?? JSON.parse(sourceText);
  if (fromSheet.document !== null && !check) {
    writeFileSync(join(designs, sourceName), penText(source, sourceText));
  }

  const others = readdirSync(designs)
    .filter((name) => name.endsWith('.pen') && name !== `${VARIABLES_SOURCE}.pen`)
    .sort();
  const drifted = [];

  for (const name of others) {
    const text = read(name);
    const synced = syncedDocument(source, JSON.parse(text));
    if (synced === null) continue;

    drifted.push(name.slice(0, -'.pen'.length));
    if (!check) writeFileSync(join(designs, name), penText(synced, text));
  }
  return { colours: fromSheet.changes, boards: drifted };
}

/** Whether Pen.app is running: `pgrep -x` matches the process name exactly. */
function penIsRunning() {
  try {
    execFileSync('pgrep', ['-xq', 'Pen']);
    return true;
  } catch {
    return false;
  }
}

/** @param {string[]} args */
function parseArgs(args) {
  const check = args.includes('--check');
  const at = args.indexOf('--designs');
  const designs = at === -1 ? DESIGNS : args[at + 1];
  const known = args.filter(
    (arg, i) => arg === '--check' || (at !== -1 && (i === at || i === at + 1)),
  );
  return designs === undefined || known.length !== args.length
    ? null
    : { check, designs: resolve(designs) };
}

/** @param {string[]} args @returns {number} The exit code. */
export function main(args) {
  const options = parseArgs(args);
  if (options === null) {
    console.error(USAGE);
    return 2;
  }
  if (!options.check && options.designs === DESIGNS && penIsRunning()) {
    console.error('Quit Pen first: an open document is written back over its file.');
    return 1;
  }

  const { colours, boards } = syncVariables(options.designs, {
    check: options.check,
    css: readFileSync(TOKENS, 'utf8'),
  });
  const [coloured, verb] = options.check ? ['differs', 'differs'] : ['written', 'synced'];
  for (const colour of colours)
    console.log(`${VARIABLES_SOURCE}.pen ${coloured} from tokens.css: ${colour}`);
  for (const stem of boards)
    console.log(`${stem}.pen ${verb} from ${VARIABLES_SOURCE}.pen`);
  if (colours.length === 0 && boards.length === 0)
    console.log(
      `${VARIABLES_SOURCE}.pen has tokens.css's colours, and every board carries its copy`,
    );
  return options.check && colours.length + boards.length > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2));
}
