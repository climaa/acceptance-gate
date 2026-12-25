// Design-board integrity. Fails when a board file, its exports and Storybook's
// planned variants disagree: a PNG and the sidecar stating its scale, a board file
// and its export, a board's drawn tiles and its tile map, or the tiles and the
// planned variants, which must join one to one.
//
// WHY THIS EXISTS. The console's shot view lays a crop of a board over a
// screenshot, and needs to know how many PNG pixels one design pixel became:
// each board is exported at its own scale (designs/STANDARD.md), so the answer
// changes every time a board grows. Each PNG therefore carries a sidecar,
// `<board>.json`, written at export time with the board's size in design pixels
// and the scale it was exported at. A re-export that forgets the sidecar would
// leave a scale that lies without anything going red; this is the red.
//
// WHAT IT CHECKS. Every PNG has a sidecar, and the PNG's own size is the
// sidecar's board size times its scale, to the pixel the exporter rounds to. A
// sidecar that leaves one of the three numbers out is red too.
//
// THE FILES. Each board is its own file, `designs/<stem>.pen`, exported to
// `exports/<stem>.png`: a board file with no export, or an export with no board
// file, is red, and each file holds exactly one board, named for its stem. A
// `.pen` is plain JSON, so it is read here directly. Every board file carries its own
// copy of the variables and themes, on purpose (designs/STANDARD.md), and each copy
// must match 00-foundations.pen's.
//
// THE COLOURS. 00-foundations' colour variables mirror the token sheet role
// for role, in light and in dark, and a copy kept by hand drifts in silence: a tile
// would go on drawing the old colour. Each is compared with its role, and a name only
// one side has is stated with its reason in board-integrity/project.mjs, or is red.
//
// THE TILES. A tier board also carries `<board>.tiles.json`: each tile's variant
// key and its rectangle in that PNG's pixels, which the shot view opens its crop
// on. Each tile file must state its board's scale, every tile must lie inside
// the PNG, and the map must list exactly the tiles the board file draws — a tile
// drawn or deleted since the export makes the console crop by a stale map.
//
// THE VALUES. A raw hex inside a tile never follows the theme, so every fill and
// stroke there is a variable unless its node is tagged `colour-exempt:`. In a
// project whose board-integrity/project.mjs says so (`HOLD_SIZES`), every
// size Pencil can bind (font size and weight, line height, letter spacing, gap,
// padding, radius, stroke width) is held to the same rule, with `size-exempt:` for
// a drawn stand-in of something CSS computes. Any other project is checked
// for colours only.
//
// THE JOIN. Read off the board files themselves: every variant Storybook plans
// has exactly one tile, on its own tier's board; every tile there is a variant
// Storybook plans. A story added without its tile is red, which is the rule "a new story ships with its tile":
// a story an agent writes needs the attended board step before it can pass.
// The planned variants are read off each Storybook build's `index.json` by the
// differ's own `planCaptures`, so the join cannot disagree with what is
// photographed. The joined boards are 01–04 and the screens boards: `05-screens` in a
// project with one app, else each app's `05-screens-<app>` for the apps the policy
// names. Every other board is reference only and never joined.
//
// WHY A ROOT TURBO TASK (`boards:check`) AND NOT A WORKSPACE TEST: designs/
// belongs to no workspace, and the join needs a Storybook build. The task names
// designs/*.pen, designs/exports/**, tokens.css and this script in its `inputs` and depends on
// `@gate/storybook#build`, so the cache answers only for files it has read.
//
// THE RULES ALONE (`--rules-only`). The values and variables rules need nothing but
// the board files, so this mode applies only those, with no Storybook join and no
// export checks, and prints one line per board. It is for boards that come before
// their stories, and for a designer iterating on a `.pen`:
//
//   ok   05-screens-census-3.pen    colour 0 · size 0 · exempt 10 · chrome 0 · variables 37
//
// TRACKED FILES ONLY. Boards, their PNGs and their tile maps are listed with `git
// ls-files`, never off the disk, so what is checked is what a clean checkout of
// the commit holds. A file git does not track, and that is not gitignored, is
// still refused by the default mode rather than skipped: turbo hashes the working
// tree whether git tracks a file or not, so a pass that skipped a new board would
// be cached and replayed after `git add`, unread. A scratch board belongs in
// .gitignore. `--rules-only` is never cached, so it names an untracked board it
// skipped instead, and a new board is not mistaken for a passing one. A tracked
// file deleted from disk without `git rm`, and a board that is not JSON, are
// named in both modes rather than dropped or crashed on.
//
// WHERE EACH RULE LIVES. One module per rule in board-integrity/, and what this
// repository answers for itself in its project.mjs. This file runs them,
// holds the checks that read the exports' own files, and names every export, so an
// importer never needs to know which module holds it.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PATHS } from '../packages/visual-diff/src/policy.mjs';
import {
  VARIABLES_SOURCE,
  readBoard,
  variableProblems,
} from './board-integrity/board-file.mjs';
import {
  BOARD_PNG,
  exportProblems,
  fileProblems,
  syncProblems,
} from './board-integrity/export-files.mjs';
import { ROOT, filesIn, loadBoards, readJson } from './board-integrity/files.mjs';
import { joinProblems, plannedVariants, tierBoardOf } from './board-integrity/join.mjs';
import { HOLD_SIZES, TOKEN_SHEET } from './board-integrity/project.mjs';
import { rawValueProblems } from './board-integrity/raw-values.mjs';
import { rulesOnlyReport } from './board-integrity/rules-only.mjs';
import { tokenProblems } from './board-integrity/tokens.mjs';

export {
  VARIABLES_SOURCE,
  readBoard,
  variableProblems,
} from './board-integrity/board-file.mjs';
export { fileProblems, syncProblems } from './board-integrity/export-files.mjs';
export { filesIn, gitNamesIn } from './board-integrity/files.mjs';
export { TIER_BOARDS, joinProblems, plannedVariants } from './board-integrity/join.mjs';
export { rawValueProblems, rawValueReport } from './board-integrity/raw-values.mjs';
export { rulesLine, rulesOnlyReport } from './board-integrity/rules-only.mjs';
export { tokenProblems } from './board-integrity/tokens.mjs';

const DESIGNS = join(ROOT, 'designs');
const EXPORTS = join(DESIGNS, 'exports');
/** Each Storybook build's index, in the order the differ captures them. */
const INDEXES = PATHS.storybookStatics.map((dir) => join(ROOT, dir, 'index.json'));
/** The token sheet the colours are read from. */
export const TOKENS = join(ROOT, TOKEN_SHEET);
const SHARED = join(ROOT, 'designs', 'shared-stories.json');
const DRAWN_AHEAD = join(ROOT, 'designs', 'drawn-ahead-stories.json');
const UNDRAWN = join(ROOT, 'designs', 'undrawn-stories.json');

/** A PNG's width and height, off its IHDR chunk: bytes 16–23, big-endian. */
function pngSize(file) {
  const header = readFileSync(file).subarray(16, 24);

  return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) };
}

/** Each PNG against its sidecar.
 *  @param {string[]} exported  The tracked names in designs/exports/. */
function scaleProblems(exported) {
  const problems = [];
  const pngs = exported.filter((name) => BOARD_PNG.test(name));

  for (const png of pngs) {
    const stem = png.slice(0, -'.png'.length);
    let sidecar;
    try {
      sidecar = readJson(join(EXPORTS, `${stem}.json`));
    } catch {
      problems.push(`${png} has no readable ${stem}.json beside it`);
      continue;
    }

    // A value left out makes the sum below NaN, which no comparison finds wrong.
    const unusable = ['width', 'height', 'scale'].filter((key) => !(sidecar[key] > 0));
    if (unusable.length > 0) {
      problems.push(
        `${stem}.json states no usable ${unusable.join(', ')}: export the board again`,
      );
      continue;
    }

    const actual = pngSize(join(EXPORTS, png));
    for (const side of ['width', 'height']) {
      const stated = Math.round(sidecar[side] * sidecar.scale);
      if (Math.abs(stated - actual[side]) > 1) {
        problems.push(
          `${png} is ${actual[side]} px ${side}, but ${stem}.json says ${sidecar[side]} × ${sidecar.scale} = ${stated}`,
        );
      }
    }
  }

  return { problems, boards: pngs.length };
}

/** Each tile map against its board's scale and PNG; returns the names it read.
 *  @param {string[]} exported  The tracked names in designs/exports/. */
function tileMapProblems(exported) {
  const problems = [];
  const tileNames = {};
  const files = exported.filter((name) => name.endsWith('.tiles.json'));

  for (const file of files) {
    const stem = file.slice(0, -'.tiles.json'.length);
    let tiles, sidecar, size;
    try {
      tiles = readJson(join(EXPORTS, file));
      sidecar = readJson(join(EXPORTS, `${stem}.json`));
      size = pngSize(join(EXPORTS, `${stem}.png`));
    } catch {
      problems.push(`${file} has no readable ${stem}.png and ${stem}.json beside it`);
      continue;
    }

    tileNames[stem] = Object.keys(tiles.tiles);
    if (tiles.scale !== sidecar.scale) {
      problems.push(
        `${file} was measured at scale ${tiles.scale}, but ${stem}.png is exported at ${sidecar.scale}: export the boards again`,
      );
    }
    for (const [name, [x, y, width, height]] of Object.entries(tiles.tiles)) {
      if (x < 0 || y < 0 || x + width > size.width || y + height > size.height) {
        problems.push(`${file}: the ${name} tile lies outside ${stem}.png`);
      }
    }
  }

  return { problems, tileNames, maps: files.length };
}

/** The stories a child shares with the parent, or none in the parent itself. */
const sharedStories = () => (existsSync(SHARED) ? readJson(SHARED).stories : []);

/** The stories a project drew before writing them, or none. */
const drawnAheadStories = () =>
  existsSync(DRAWN_AHEAD) ? readJson(DRAWN_AHEAD).stories : [];

/** The stories a project wrote before drawing them, or none. */
const undrawnStories = () => (existsSync(UNDRAWN) ? readJson(UNDRAWN).stories : []);

const builtVariants = () =>
  plannedVariants(INDEXES.map((path) => readFileSync(path, 'utf8')));

/** The story ids this repository's Storybook plans, sorted: what a child's
 *  `designs/shared-stories.json` lists when the parent prints it. */
function printStories() {
  const stories = [...new Set(builtVariants().map((variant) => variant.id))].sort();
  const shared = { from: 'climaa/acceptance-gate', stories };
  console.log(JSON.stringify(shared, null, 2));
}

/** Every board file, read: its problems, its tiles, its variables' fingerprint, and the
 *  source board's variables themselves. */
function boardFiles() {
  const { stems, listed, documents, unreadable, untracked } = loadBoards(ROOT);
  const problems = [
    ...Object.entries(unreadable).map(([name, why]) => `designs/${name} ${why}`),
    ...untracked.map(
      (name) =>
        `designs/${name} is not tracked: \`git add\` it, or gitignore it as a scratch board; ` +
        `an untracked board is never checked, and the cache cannot tell it apart`,
    ),
  ];
  const tileNames = {};
  const fingerprints = {};

  for (const stem of stems) {
    const board = readBoard(documents[stem], stem);
    problems.push(
      ...board.problems,
      ...rawValueProblems(documents[stem], stem, { sizes: HOLD_SIZES }),
    );
    tileNames[stem] = board.tileNames;
    fingerprints[stem] = board.fingerprint;
  }

  const variables = documents[VARIABLES_SOURCE]?.variables;
  return { problems, tileNames, fingerprints, variables, stems: listed };
}

function rulesOnly() {
  const { ok, lines } = rulesOnlyReport();
  for (const line of lines) console.log(line);
  // exitCode, not exit(): stdout to a pipe is asynchronous, and exiting at once can
  // cut the per-board lines off before they are written.
  process.exitCode = ok ? 0 : 1;
}

/** The join of the boards' tiles with what the Storybook builds plan, or a line for
 *  each build that is missing. */
function storybookProblems(tileNames) {
  const unbuilt = INDEXES.filter((path) => !existsSync(path));
  if (unbuilt.length > 0) {
    return unbuilt.map(
      (path) =>
        `no Storybook build at ${path}: run \`pnpm turbo run boards:check\`, which builds it first`,
    );
  }

  return joinProblems(
    tileNames,
    builtVariants().map((variant) => variant.key),
    sharedStories(),
    drawnAheadStories(),
    undrawnStories(),
  );
}

function main() {
  if (process.argv.includes('--print-stories')) return printStories();
  if (process.argv.includes('--rules-only')) return rulesOnly();

  const boards = boardFiles();
  const exported = filesIn(ROOT, EXPORTS);
  const scales = scaleProblems(exported.tracked);
  const maps = tileMapProblems(exported.tracked);
  const pngStems = exported.tracked
    .filter((name) => BOARD_PNG.test(name))
    .map((name) => name.slice(0, -'.png'.length));
  const tierStems = boards.stems.filter((stem) => tierBoardOf(stem));
  const problems = [
    ...boards.problems,
    ...exportProblems(exported),
    ...fileProblems(boards.stems, pngStems),
    ...scales.problems,
    ...variableProblems(boards.fingerprints),
    ...tokenProblems(boards.variables, readFileSync(TOKENS, 'utf8')),
    ...maps.problems,
    ...tierStems.flatMap((stem) =>
      syncProblems(stem, boards.tileNames[stem], maps.tileNames[stem] ?? []),
    ),
  ];

  problems.push(...storybookProblems(boards.tileNames));

  if (problems.length > 0) {
    console.error(
      '✗ the design boards disagree with their exports, tokens.css or Storybook:',
    );
    for (const problem of problems) console.error(`    ${problem}`);
    console.error(
      '  See designs/STANDARD.md: draw the tile, then export the boards again.',
    );
    process.exit(1);
  }

  console.log(
    `✓ design boards OK — ${boards.stems.length} board files, ${maps.maps} tile maps, every planned variant drawn once.`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
