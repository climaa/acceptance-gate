// Copies 00-foundations.pen's variables and themes into every other board file, so a
// variable is changed in one file and carried by a command rather than by hand.
//
//   pnpm boards:sync            write every board whose copy differs
//   pnpm boards:sync --check    write nothing; exit 1 naming each board that differs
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
import { VARIABLES_SOURCE, readBoard } from '../board-scale-integrity.mjs';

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

/**
 * Every board file in `designs` whose copy differs from the source's, by stem, sorted;
 * each one rewritten unless `check` is set. A file keeps Pen's two-space layout and
 * its trailing newline, or the lack of one.
 *
 * @param {string} designs  The directory holding the `.pen` files.
 * @param {{ check?: boolean }} [options]
 * @returns {string[]}
 */
export function syncVariables(designs, { check = false } = {}) {
  const read = (/** @type {string} */ name) => readFileSync(join(designs, name), 'utf8');
  const source = JSON.parse(read(`${VARIABLES_SOURCE}.pen`));
  const others = readdirSync(designs)
    .filter((name) => name.endsWith('.pen') && name !== `${VARIABLES_SOURCE}.pen`)
    .sort();
  const drifted = [];

  for (const name of others) {
    const text = read(name);
    const synced = syncedDocument(source, JSON.parse(text));
    if (synced === null) continue;

    drifted.push(name.slice(0, -'.pen'.length));
    if (!check) {
      const newline = text.endsWith('\n') ? '\n' : '';
      writeFileSync(join(designs, name), JSON.stringify(synced, null, 2) + newline);
    }
  }
  return drifted;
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

  const drifted = syncVariables(options.designs, options);
  const verb = options.check ? 'differs' : 'synced';
  for (const stem of drifted)
    console.log(`${stem}.pen ${verb} from ${VARIABLES_SOURCE}.pen`);
  if (drifted.length === 0)
    console.log(`every board carries ${VARIABLES_SOURCE}.pen's copy`);
  return options.check && drifted.length > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2));
}
