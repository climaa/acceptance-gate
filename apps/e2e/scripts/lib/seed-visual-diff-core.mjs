// What `seed-visual-diff.mjs` does, without the process around it.
//
// The script is a CLI: it reads `process.argv`, wipes a directory and exits 1 on
// the first broken promise. None of that can run under a test, so everything the
// seed decides lives here instead, takes its directories as arguments, and throws
// a `SeedError` where the script used to exit. The script catches that one class,
// prints its message and exits 1, exactly as before; anything else is a bug and is
// left to crash with its stack.
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

import { SKIP_TAG, THRESHOLDS, parseVariantKey } from '@gate/visual-diff/policy';

/**
 * The five labels apps/e2e/steps/acceptance/visual-diff-console.steps.ts pins as
 * `SEEDED_SETS`, restated rather than imported: this is a `.mjs` script and
 * that is a TypeScript module compiled by Playwright's own loader. A drift
 * between the two lists is visible immediately — the console scenarios assert
 * every one of these rows by label.
 */
export const PINNED_LABELS = [
  'main-2026-08-17',
  'main-2026-08-16',
  'main-2026-08-13',
  'main-2026-08-12',
  'main-2026-08-11',
];

/** The console renders a set's size with `formatBytes`, which only reaches "kB"
 *  above a thousand bytes — and the listing scenario asserts `kB` or `MB`. A
 *  shot tree under this is a world that would fail that assertion with "980 B",
 *  which reads as a broken app rather than as a thin seed. */
export const MIN_SET_BYTES = 1_000;

/** Every shot is this many pixels square. Small enough that eighteen of them
 *  per set cost nothing, large enough that a drifted variant differs by more
 *  than `THRESHOLDS.maxDiffPixels` and lands in `changed` rather than being
 *  absorbed by the allowance. */
export const SHOT_PX = 16;

/** A promise the seed could not keep. The message is the whole report: the
 *  script prints it after `✗ seed-visual-diff:` and exits 1. */
export class SeedError extends Error {
  name = 'SeedError';
}

function check(condition, message) {
  if (!condition) throw new SeedError(message);
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

// ---- Deterministic PNGs ---------------------------------------------------

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }

  return value >>> 0;
});

/** The CRC-32 a PNG chunk carries (ISO 3309, the one zlib and gzip use). */
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);

  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');

  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);

  return Buffer.concat([head, data, crc]);
}

/** SHA-256 over the seed, extended by block index — deterministic, and
 *  incompressible enough that a shot's size is its pixel count rather than
 *  whatever deflate makes of a flat colour. */
function noise(seed, length) {
  const out = Buffer.alloc(length);
  for (let filled = 0, block = 0; filled < length; block += 1) {
    const digest = createHash('sha256').update(`${seed}:${block}`).digest();
    digest.copy(out, filled, 0, Math.min(digest.length, length - filled));
    filled += digest.length;
  }

  return out;
}

/**
 * One shot: an 8-bit RGBA PNG of {@link SHOT_PX} squared, whose pixels are a
 * pure function of `seed`.
 *
 * Real PNG bytes, not a placeholder: `pngjs` decodes these in the differ's own
 * comparer and `pngSize` reads their IHDR, so a shot that is not a shot fails
 * the compare rather than the assertion about it.
 */
export function shotPng(seed) {
  const stride = SHOT_PX * 4;
  const pixels = noise(seed, SHOT_PX * stride);
  // Opaque, so a comparer never has to reason about alpha it was not given.
  for (let index = 3; index < pixels.length; index += 4) pixels[index] = 0xff;

  const raw = Buffer.alloc(SHOT_PX * (1 + stride));
  for (let row = 0; row < SHOT_PX; row += 1) {
    // Filter byte 0 (None) per scanline — the whole PNG filter vocabulary this
    // needs, since nothing here is trying to compress well. `Buffer.alloc`
    // already zeroed it; the copy below is what must land after it.
    pixels.copy(raw, row * (1 + stride) + 1, row * stride, (row + 1) * stride);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(SHOT_PX, 0);
  header.writeUInt32BE(SHOT_PX, 4);
  header.set([8, 6, 0, 0, 0], 8);

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** What a shot is seeded from. A drifted variant mixes its set's label in, so
 *  the same key is different bytes in two sets and the compare reports it
 *  `changed`; everything else is byte-identical across sets and reports
 *  `unchanged`. */
export function shotSeed(label, key, drifted) {
  return drifted.includes(key) ? `${label}::${key}` : key;
}

// ---- The overlay ----------------------------------------------------------

/** The fabricated half of a world, read from `seed/visual-diff/`. */
export function readOverlay(dir) {
  return {
    sets: readJson(join(dir, 'sets.json')).sets,
    history: readJson(join(dir, 'history.json')),
    worktrees: readJson(join(dir, 'worktrees.json')),
    shots: readJson(join(dir, 'shots.json')),
    graft: readJson(join(dir, 'report-graft.json')),
    baselineEnv: readJson(join(dir, 'baseline-env.json')),
  };
}

/** Worst first by the shared box, ties by key — `artifacts.mjs`'s own order, so
 *  a grafted variant sits where the differ would have written it. */
export function worstFirst(left, right) {
  if (left.overlapDiffPixels !== right.overlapDiffPixels) {
    return right.overlapDiffPixels - left.overlapDiffPixels;
  }

  return left.key < right.key ? -1 : 1;
}

/**
 * Graft the fabricated variants into the copied report.
 *
 * `unchanged` is carried over rather than recomputed: the differ drops those
 * variants before `summary.variants` is written, so the only record of them is
 * the count the fixture already holds. Every other bucket is counted from the
 * array, which is what makes the counts true of the file rather than of the
 * fixture they started as.
 */
export function graftReport(target, graft) {
  const file = join(target, 'reports', graft.report, 'summary.json');
  const summary = readJson(file);

  const variants = [...summary.variants, ...graft.variants].sort(worstFirst);
  const counts = { ...summary.counts };
  for (const bucket of Object.keys(counts)) {
    if (bucket === 'unchanged') continue;
    counts[bucket] = variants.filter((variant) => variant.bucket === bucket).length;
  }

  // `isSample` is provenance on the committed fixture. This tree is an
  // instance's own data directory, and a report claiming to be a sample inside
  // one would be the file disagreeing with the console reading it.
  delete summary.isSample;

  writeJson(file, {
    ...summary,
    counts,
    warnings: [...summary.warnings, ...graft.warnings],
    variants,
  });

  writeGraftedShots(join(target, 'reports', graft.report, 'shots'), graft.variants);
}

/** The PNGs each side of a grafted variant leaves behind. A `removed` variant
 *  has no candidate by definition — it is a baseline the run did not reproduce —
 *  and an `added` one no baseline, so neither gets a diff. */
const GRAFTED_KINDS = {
  removed: ['baseline'],
  added: ['candidate'],
};

/** The three PNGs a reviewable variant is opened as, or the one a variant with
 *  a single side has. */
function writeGraftedShots(dir, variants) {
  mkdirSync(dir, { recursive: true });

  for (const variant of variants) {
    const kinds = GRAFTED_KINDS[variant.bucket] ?? ['baseline', 'candidate', 'diff'];
    for (const kind of kinds) {
      writeFileSync(
        join(dir, `${variant.key}.${kind}.png`),
        shotPng(`${variant.key}.${kind}`),
      );
    }
  }
}

/** One flat directory of PNGs per set — the layout lib/jobs.ts documents and
 *  lib/runner.ts's `readSet` reads. */
export function writeShotTrees(target, sets, shots) {
  for (const set of sets) {
    const dir = join(target, 'sets', set.label);
    mkdirSync(dir, { recursive: true });

    for (const key of shots.variants) {
      writeFileSync(
        join(dir, `${key}.png`),
        shotPng(shotSeed(set.label, key, shots.drifted)),
      );
    }
  }
}

/** A corpus and its stamp, for the one world allowed to write. Kept after the
 *  console's accept was retired: this is the tree `lib/baselines.ts` reads a
 *  canonical set out of, and the delete route refuses by name. */
export function writeBaselines(target, shots, baselineEnv) {
  const dir = join(target, '__baselines__');
  mkdirSync(dir, { recursive: true });

  for (const key of shots.variants) writeFileSync(join(dir, `${key}.png`), shotPng(key));
  writeJson(join(dir, 'BASELINE_ENV.json'), baselineEnv);
}

// ---- Verification ---------------------------------------------------------

const HISTORY_KEYS = [
  'id',
  'mode',
  'label',
  'startedAt',
  'endedAt',
  'exitCode',
  'reportId',
];

function dirBytes(dir) {
  return readdirSync(dir).reduce(
    (total, name) => total + statSync(join(dir, name)).size,
    0,
  );
}

export function verifySets(target, sets) {
  const labels = sets.map((set) => set.label);
  check(
    labels.join() === PINNED_LABELS.join(),
    `seed/visual-diff/sets.json lists ${labels.join(', ')}, the scenarios pin ${PINNED_LABELS.join(', ')}`,
  );

  for (const label of labels) {
    const bytes = dirBytes(join(target, 'sets', label));
    check(
      bytes >= MIN_SET_BYTES,
      `sets/${label} is ${bytes} bytes — under ${MIN_SET_BYTES}, the console would render it as "B" and the listing scenario asserts kB or MB`,
    );
  }
}

export function verifyShots(shots) {
  for (const key of shots.variants) {
    check(
      parseVariantKey(key) !== null,
      `${key} is not a variant key the differ can place`,
    );
  }
  for (const key of shots.drifted) {
    check(
      shots.variants.includes(key),
      `drifted key ${key} is not one of the seeded variants`,
    );
  }

  const drifted = SHOT_PX * SHOT_PX;
  check(
    drifted > THRESHOLDS.maxDiffPixels,
    `a ${SHOT_PX}x${SHOT_PX} shot differs by at most ${drifted} pixels, inside the ${THRESHOLDS.maxDiffPixels}-pixel allowance`,
  );
}

/** The canonical field order, as a comparator: a record carrying an extra key
 *  sorts it to the front (`indexOf` −1) and fails the join below. */
const byKeyOrder = (left, right) =>
  HISTORY_KEYS.indexOf(left) - HISTORY_KEYS.indexOf(right);

export function verifyHistory(target) {
  const history = readJson(join(target, 'history.json'));
  const outcomes = new Set();

  for (const record of history) {
    check(
      HISTORY_KEYS.join() === Object.keys(record).sort(byKeyOrder).join(),
      `history record ${record.id} does not carry exactly ${HISTORY_KEYS.join(', ')}`,
    );
    outcomes.add(record.exitCode);
  }

  // The four outcome words the console derives (lib/outcome.ts): 0, 1, anything
  // above, and the null an interrupted run keeps.
  for (const exitCode of [0, 1, 2, null]) {
    check(outcomes.has(exitCode), `no history record exits ${exitCode}`);
  }
}

/** A report's chips have to add up to the cards under them: every bucket but
 *  `unchanged` is one variant in the array, and `unchanged` is only ever the
 *  count the differ left behind. */
export function verifyCounts(reportId, { counts, variants }) {
  const present = variants.length + counts.unchanged;
  const counted = Object.values(counts).reduce((sum, count) => sum + count, 0);

  check(
    present === counted,
    `${reportId}: ${counted} counted, ${present} variants + unchanged`,
  );
}

export function verifyReport(target, graft) {
  const summary = readJson(join(target, 'reports', graft.report, 'summary.json'));

  verifyCounts(graft.report, summary);
  check(summary.counts.a11y > 0, `${graft.report} carries no accessibility failure`);
  check(summary.counts.removed > 0, `${graft.report} carries no removed variant`);
  // The added story the design scenario opens beside its design: its after set
  // has to hold its screenshot, or the shot view it links to is a 404.
  const added = summary.variants.filter((variant) => variant.bucket === 'added');
  check(added.length > 0, `${graft.report} carries no added variant`);
  for (const { key } of added) {
    check(
      existsAsFile(join(target, 'sets', graft.report.split('__')[1], `${key}.png`)),
      `${graft.report}'s added ${key} is not in its after set`,
    );
  }
  check(
    summary.warnings.some((warning) => warning.includes('unstable')),
    `${graft.report} carries no warning about an unstable story`,
  );
  // The skipped-story line the report scenario asserts a reviewer is shown. This
  // one is NOT fabricated: the committed fixture is a real report, and a real run
  // emits the skip line, so the warning arrives through the copy rather than the
  // overlay. That is exactly why it needs asserting here — a warning nothing owns
  // is a warning a future fixture refresh can drop without anything noticing, and
  // the scenario downstream would then pass or fail on data no one chose.
  //
  // Matched on SKIP_TAG rather than on the sentence, so renaming the tag fails the
  // seed instead of quietly leaving the fixture describing a tag that is gone.
  check(
    summary.warnings.some((warning) => warning.includes(`skipped by ${SKIP_TAG}`)),
    `${graft.report} carries no warning about a skipped story`,
  );
}

function existsAsFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Everything the seed wrote, read back. A seed the app cannot read has to fail
 *  here rather than three scenarios into a browser run. */
export function verify(target, overlay, mutating) {
  verifyShots(overlay.shots);
  verifySets(target, overlay.sets);
  verifyHistory(target);
  verifyReport(target, overlay.graft);

  const registry = join(target, 'worktrees.json');
  check(
    existsAsFile(registry) !== mutating,
    mutating
      ? 'the mutating world registered a worktree — the prune it owns would skip that set'
      : 'the seeded world registered no worktree, so no delete can be refused',
  );
}

// ---- The script's two decisions -------------------------------------------

export const USAGE = 'usage: seed-visual-diff.mjs <target-dir> [--mutating|--empty]';

/** `<target-dir> [--mutating|--empty]`, resolved against the working directory. */
export function parseArgs(argv) {
  const flags = argv.filter((arg) => arg.startsWith('--'));
  const [dir, ...extra] = argv.filter((arg) => !arg.startsWith('--'));

  check(dir && extra.length === 0, USAGE);
  for (const flag of flags) {
    check(flag === '--mutating' || flag === '--empty', `unknown flag ${flag}`);
  }

  return {
    target: resolve(dir),
    mutating: flags.includes('--mutating'),
    empty: flags.includes('--empty'),
  };
}

/**
 * Build one world in `target`, from the committed fixture at `fixtures` and the
 * overlay at `overlayDir`, read it back, and return the line the script prints.
 *
 * `target` is wiped, always. A world that survived the last run is a world the
 * last run may have deleted half of, and a suite whose first scenario depends on
 * that is a suite that passes locally and fails on a fresh clone.
 */
export function seedWorld({ target, mutating, empty, fixtures, overlayDir }) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });

  // The sample world seeds nothing. An empty data directory is what a deployed
  // instance that has captured nothing looks like, and the app falls back to
  // its committed fixtures and badges itself — which is the state under test.
  if (empty) return `✓ seed-visual-diff — ${target} is empty (sample mode)`;

  const overlay = readOverlay(overlayDir);

  cpSync(fixtures, target, { recursive: true });
  writeJson(join(target, 'sets.json'), { sets: overlay.sets });
  writeJson(join(target, 'history.json'), overlay.history);
  if (!mutating) writeJson(join(target, 'worktrees.json'), overlay.worktrees);
  graftReport(target, overlay.graft);
  writeShotTrees(target, overlay.sets, overlay.shots);
  if (mutating) writeBaselines(target, overlay.shots, overlay.baselineEnv);

  verify(target, overlay, mutating);

  const hold = mutating ? ', baselines, no worktree hold' : ', one worktree hold';
  return `✓ seed-visual-diff — ${target}: ${overlay.sets.length} sets, ${overlay.history.length} runs${hold}`;
}
