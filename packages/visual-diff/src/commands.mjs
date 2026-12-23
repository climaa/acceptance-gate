// @ts-check
//
// The command layer: `check` and `accept`, wiring the five modules under it into one
// flow. Every impure edge — the filesystem, the static server, the browser, the host
// probe — arrives as an injected dependency, so the whole flow is exercised in the suite
// with no browser, no socket and no real baseline on disk.
//
// The exit code is the product. Three of them, from `policy.EXIT`: the UI is unchanged,
// a human must look, or the gate itself is broken. Everything below is in service of
// never returning the wrong one — in particular, never returning 0 for a run that proved
// nothing.

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

import { buildSummary, renderSummaryMd } from './artifacts.mjs';
import {
  captureAll,
  filterNeedles,
  launchBrowser,
  localeSanity,
  matchesFilter,
  themeSanity,
  viewportSanity,
} from './capture.mjs';
import { compareAll, comparePixels, isStrict } from './compare.mjs';
import {
  EXIT,
  HOST,
  PATHS,
  REVIEW_ONLY_TAG,
  SKIP_TAG,
  assertWithinBudget,
  isReviewTheme,
} from './policy.mjs';
import { LOOPBACK_HOST, createStaticServer } from './static-server.mjs';
import { planCaptures, readIndex } from './storybook-index.mjs';

/** @typedef {import('./artifacts.mjs').Summary} Summary */
/** @typedef {import('./capture.mjs').CaptureResult} CaptureResult */
/** @typedef {import('./compare.mjs').Comparison} Comparison */
/** @typedef {import('./storybook-index.mjs').PlannedVariant} PlannedVariant */

/** The permission to compare against baselines captured on another host. Read exactly
 *  `'1'`, never truthiness — the variable flows through turbo into CI, where
 *  `VISUAL_DIFF_ALLOW_HOST_MISMATCH=false` is a string that would otherwise wave the
 *  guard through. Same rule, and the same reason, as `compare.mjs`'s `STRICT_ENV`. */
export const ALLOW_HOST_MISMATCH_ENV = 'VISUAL_DIFF_ALLOW_HOST_MISMATCH';

const PNG_SUFFIX = '.png';

/** Every `PATHS` entry is repo-root-relative, so the CLI means the same directory
 *  whichever workspace it was invoked from — including from inside the container, whose
 *  working directory is not the caller's. */
const REPO_ROOT = path.resolve(new URL('../../..', import.meta.url).pathname);

/** A `PATHS` entry resolved against the repo root the command was pointed at.
 *  @param {string} rootDir @returns {(relative: string) => string} */
const under = (rootDir) => (relative) => path.join(rootDir, relative);

/** @typedef {(file: string, encoding: 'utf8') => Promise<string>} ReadText */
/** @typedef {(file: string) => Promise<Uint8Array>} ReadBytes */

/** The filesystem surface the two commands use, and nothing beyond it.
 *  @typedef {{ readFile: ReadText & ReadBytes,
 *              writeFile: (file: string, data: string | Uint8Array) => Promise<void>,
 *              mkdir: (dir: string, options: { recursive: true }) => Promise<unknown>,
 *              readdir: (dir: string) => Promise<string[]>,
 *              rm: (file: string) => Promise<void> }} GateFs */

/** What one capture run produced: the shots, and the browser build that took them —
 *  which `accept` stamps into `BASELINE_ENV.json` and no later reader can recover.
 *  @typedef {{ captures: CaptureResult[], chromium: string }} CaptureRun */

/** @typedef {{ fs: GateFs,
 *              readIndex: typeof readIndex,
 *              planCaptures: typeof planCaptures,
 *              serve: (rootDir: string) => Promise<{ baseUrl: string,
 *                                                    close: () => Promise<void> }>,
 *              capture: (run: { variants: PlannedVariant[], baseUrl: string,
 *                               ledger?: boolean }) => Promise<CaptureRun>,
 *              compare: typeof compareAll,
 *              writeArtifacts: typeof writeArtifacts,
 *              host: () => Promise<Record<string, string>>,
 *              env: Record<string, string | undefined>,
 *              storybookStatics: readonly string[] }} Deps */

/** `includeReviewOnly` plans the stories carrying {@link REVIEW_ONLY_TAG} as well — the
 *  surface `apps/visual-diff-ui` goes through when a person asks for a set.
 *  `reviewThemes` is its twin for a look: every planned story is shot in those of
 *  `policy.REVIEW_THEMES` too. The CLI has a flag for neither and neither command turns
 *  one on by itself: the gate captures the committed corpus and nothing else.
 *  @typedef {{ rootDir?: string, filter?: string | readonly string[],
 *              allowHostMismatch?: boolean, includeReviewOnly?: boolean,
 *              reviewThemes?: readonly string[] }} Options */

/** What one run is answerable for: the variants to shoot, and the stories held back —
 *  each list reported rather than left as a hole in the corpus nobody can see.
 *  @typedef {{ variants: PlannedVariant[], skipped: string[], reviewOnly: string[],
 *              emptyRoots: string[] }} Plan */

/** @typedef {{ exitCode: number, message: string, summary?: Summary,
 *              written?: string[], pruned?: string[] }} CommandResult */

const require = createRequire(import.meta.url);

/** @param {string} rootDir @returns {Promise<{ baseUrl: string, close: () => Promise<void> }>} */
async function serve(rootDir) {
  const { port, close } = await createStaticServer(rootDir).listen();

  return { baseUrl: `http://${LOOPBACK_HOST}:${port}`, close };
}

/** The browser a capture drives. A seam for the ledger flag's test, never for a caller. */
const DRIVER = Object.freeze({ launch: launchBrowser, shoot: captureAll });

/** One browser for the whole run, closed however the run ends.
 *
 *  `ledger` is forwarded, and off unless a caller asks: the console's capture script
 *  asks, `check` never does.
 *  @param {{ variants: PlannedVariant[], baseUrl: string, ledger?: boolean }} run
 *  @param {{ launch: () => Promise<Pick<import('playwright').Browser, 'version' | 'close'>>,
 *            shoot: (run: { variants: PlannedVariant[], baseUrl: string,
 *                           browser: any, ledger: boolean }) => Promise<CaptureResult[]> }} [driver]
 *  @returns {Promise<CaptureRun>} */
export async function capture({ variants, baseUrl, ledger = false }, driver = DRIVER) {
  const browser = await driver.launch();

  try {
    return {
      captures: await driver.shoot({ variants, baseUrl, browser, ledger }),
      chromium: browser.version(),
    };
  } finally {
    await browser.close();
  }
}

/** This machine, in the shape `BASELINE_ENV.json` records. The Playwright version is
 *  read off the installed package rather than restated: the whole point of the stamp is
 *  that it describes what actually ran.
 *  @returns {Promise<Record<string, string>>} */
export async function probeHost() {
  return {
    platform: process.platform,
    arch: process.arch,
    image: HOST.image,
    playwright: require('playwright/package.json').version,
  };
}

/** The real modules behind every injected edge. Built fresh per call so a test that
 *  overrides one member cannot leak into the next.
 *  @returns {Deps} */
export function defaultDeps() {
  return {
    fs: /** @type {GateFs} */ ({ readFile, writeFile, mkdir, readdir, rm }),
    readIndex,
    planCaptures,
    serve,
    capture,
    compare: compareAll,
    writeArtifacts,
    host: probeHost,
    env: process.env,
    storybookStatics: PATHS.storybookStatics,
  };
}

/** @param {unknown} cause */
const messageOf = (cause) => (cause instanceof Error ? cause.message : String(cause));

/** @param {string} message @returns {CommandResult} */
const broken = (message) => ({ exitCode: EXIT.broken, message });

/** One Storybook build's entries, each carrying the build it came from. A build that
 *  is missing is a broken run, never a smaller one. A build after the first may list
 *  no entries yet — a package whose first story has not landed — and reads as none.
 *  @param {Deps} deps @param {(relative: string) => string} at @param {string} root
 *  @param {boolean} allowEmpty */
async function readRoot(deps, at, root, allowEmpty) {
  let text;
  try {
    text = await deps.fs.readFile(at(`${root}/index.json`), 'utf8');
  } catch {
    throw new Error(`no Storybook build at ${root} — run \`pnpm turbo run build\` first`);
  }

  return deps.readIndex(text, root, { allowEmpty });
}

/** Why a run that planned nothing planned nothing, story by story and tag by tag: one
 *  sentence naming {@link SKIP_TAG} would send a reader looking for a skip reason on a
 *  story that carries none.
 *  @param {readonly string[]} skipped @param {readonly string[]} reviewOnly
 *  @returns {string} */
const heldBack = (skipped, reviewOnly) =>
  [
    ...skipped.map((id) => `${id} (${SKIP_TAG})`),
    ...reviewOnly.map((id) => `${id} (${REVIEW_ONLY_TAG})`),
  ].join(', ');

/** The variants one run captures, from every build in `deps.storybookStatics`.
 *  Every failure here is `EXIT.broken`, never a quietly smaller run: a differ that
 *  captures fewer stories than the builds contain reports green over an unexamined UI.
 *  @param {Deps} deps @param {(relative: string) => string} at
 *  @param {{ filter?: string | readonly string[], includeReviewOnly?: boolean,
 *            reviewThemes?: readonly string[] }} opts
 *  @returns {Promise<Plan>} */
async function readPlan(
  deps,
  at,
  { filter, includeReviewOnly = false, reviewThemes = [] },
) {
  const roots = deps.storybookStatics;
  const read = await Promise.all(
    roots.map((root, index) => readRoot(deps, at, root, index > 0)),
  );
  const emptyRoots = roots.filter((_, index) => read[index]?.length === 0);
  const entries = read.flat().filter((entry) => matchesFilter(filter, entry));
  if (entries.length === 0) {
    throw new Error(
      `--filter ${filterNeedles(filter).join(', ')} matched no story in ${roots.join(', ')}`,
    );
  }

  const { variants, skipped, reviewOnly } = deps.planCaptures(entries, {
    includeReviewOnly,
    reviewThemes,
  });
  if (variants.length === 0) {
    throw new Error(
      `every story this run covers is held back (${heldBack(skipped, reviewOnly)}) — there is nothing to capture`,
    );
  }

  return { variants, skipped, reviewOnly, emptyRoots };
}

/** Serve one build, capture its variants against it, and close the server however the
 *  capture ended — a leaked server holds the process open long after the last shot.
 *  @param {Deps} deps @param {(relative: string) => string} at @param {string} root
 *  @param {PlannedVariant[]} variants @returns {Promise<CaptureRun>} */
async function captureRoot(deps, at, root, variants) {
  const server = await deps.serve(at(root));

  try {
    return await deps.capture({ variants, baseUrl: server.baseUrl });
  } finally {
    await server.close();
  }
}

/** Every build's variants, each shot against the build that holds it, one build at a
 *  time, in `deps.storybookStatics` order: a story's `iframe.html` is its own build's.
 *  A variant naming no build is the first build's.
 *  @param {Deps} deps @param {(relative: string) => string} at
 *  @param {PlannedVariant[]} variants @returns {Promise<CaptureRun>} */
async function runCapture(deps, at, variants) {
  const [first] = deps.storybookStatics;
  const runs = [];
  for (const root of deps.storybookStatics) {
    const own = variants.filter((variant) => (variant.root ?? first) === root);
    if (own.length > 0) runs.push(await captureRoot(deps, at, root, own));
  }

  return {
    captures: runs.flatMap((run) => run.captures),
    chromium: runs[0]?.chromium ?? '',
  };
}

/** All three gates, over the shots that are actually shots: an errored variant carries
 *  whatever the page looked like when it failed, and judging the theme axis by those
 *  would fire the gate on a story bug.
 *  @param {readonly CaptureResult[]} captures @throws {import('./capture.mjs').SanityError} */
function assertSane(captures) {
  const shots = captures.filter((result) => result.bucket !== 'errored');

  themeSanity(shots);
  viewportSanity(shots);
  localeSanity(shots);
}

/** One committed baseline, as the `[key, bytes]` pair its map is built from: the key is
 *  the filename minus `.png`, which is `policy.variantKey` by construction.
 *  @param {GateFs} fs @param {string} dir @param {string} name
 *  @returns {Promise<[string, Uint8Array]>} */
const readBaseline = async (fs, dir, name) => [
  name.slice(0, -PNG_SUFFIX.length),
  await fs.readFile(path.join(dir, name)),
];

/** The committed baselines, keyed by `policy.variantKey` — the same name the capture
 *  plan carries. An absent directory is an empty map, not an error: the first run of a
 *  new corpus has no baselines and reports every variant as `added`.
 *  @param {GateFs} fs @param {string} dir @returns {Promise<Map<string, Uint8Array>>} */
async function readBaselines(fs, dir) {
  let names;
  try {
    names = await fs.readdir(dir);
  } catch {
    return new Map();
  }

  const entries = await Promise.all(
    names
      .filter((name) => name.endsWith(PNG_SUFFIX))
      .map((name) => readBaseline(fs, dir, name)),
  );

  return new Map(entries);
}

/** @param {GateFs} fs @param {string} file @returns {Promise<Record<string, string> | null>} */
async function readJson(fs, file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

/** The recorded fields that disagree with this host. An unrecorded field counts as a
 *  mismatch: a stamp that does not say which platform it was captured on cannot prove
 *  the baselines are comparable, and reading its silence as agreement is how a guard
 *  becomes decorative.
 *  @param {Readonly<Record<string, string | undefined>>} recorded
 *  @param {Readonly<Record<string, string>>} actual
 *  @returns {string[]} */
export function mismatchedHostKeys(recorded, actual) {
  return HOST.comparedKeys.filter((key) => recorded[key] !== actual[key]);
}

/** @param {Record<string, string | undefined>} env @param {boolean} flag */
const allowsHostMismatch = (env, flag) => flag || env[ALLOW_HOST_MISMATCH_ENV] === '1';

/** @typedef {{ blocked: boolean, message: string, warnings: string[] }} HostGuard */

/** A run the guard lets through, carrying whatever it still wants the report to say.
 *  @param {string[]} [warnings] @returns {HostGuard} */
const comparable = (warnings = []) => ({ blocked: false, message: '', warnings });

/** @param {Readonly<Record<string, string | undefined>>} recorded
 *  @param {Readonly<Record<string, string>>} actual @param {readonly string[]} keys */
const describeMismatch = (recorded, actual, keys) =>
  keys
    .map(
      (key) =>
        `${key}: baselines ${recorded[key] ?? '(unrecorded)'}, here ${actual[key]}`,
    )
    .join('; ');

/** Baselines are only comparable to shots from the host that took them, so a mismatch
 *  is a broken gate rather than a diff to review.
 *
 *  `--allow-host-mismatch` downgrades *the mismatch* to an advisory warning and nothing
 *  else: the diff verdict stays authoritative, so a run under the flag still exits 1 on
 *  a change. An unconditional 0 here would silently turn the gate off for every CI run
 *  carrying the environment variable.
 *  @param {Deps} deps @param {(relative: string) => string} at
 *  @param {{ allowHostMismatch: boolean, hasBaselines: boolean }} run
 *  @returns {Promise<HostGuard>} */
async function guardHost(deps, at, { allowHostMismatch, hasBaselines }) {
  const recorded = await readJson(deps.fs, at(PATHS.baselineEnv));
  if (!recorded) {
    // A first run has no baselines to be incomparable to, so the missing stamp is only
    // worth saying once there is something committed it should have described.
    if (!hasBaselines) return comparable();

    return comparable([
      `${PATHS.baselineEnv} is missing — the committed baselines name no host, so nothing proves this run is comparable to them`,
    ]);
  }

  const actual = await deps.host();
  const mismatched = mismatchedHostKeys(recorded, actual);
  if (mismatched.length === 0) return comparable();

  const detail = describeMismatch(recorded, actual, mismatched);
  if (!allowsHostMismatch(deps.env, allowHostMismatch)) {
    return {
      blocked: true,
      message: `this host is not the one the baselines were captured on (${detail}) — capture inside ${HOST.image}, or pass --allow-host-mismatch to compare anyway`,
      warnings: [],
    };
  }

  return comparable([
    `host mismatch allowed (${detail}) — a pixel difference in this run may be this machine's rather than the UI's`,
  ]);
}

/** The baselines a run is answerable for. A filtered run captures part of the corpus by
 *  design, so every baseline outside it would come back `removed` — a narrowed run
 *  failing over the stories it deliberately did not shoot.
 *  @param {ReadonlyMap<string, Uint8Array>} baselines
 *  @param {readonly PlannedVariant[]} covered
 *  @returns {Map<string, Uint8Array>} */
function coveredBaselines(baselines, covered) {
  const keys = new Set(covered.map((variant) => variant.key));

  return new Map([...baselines].filter(([key]) => keys.has(key)));
}

/** @param {readonly string[]} emptyRoots */
const emptyBuildWarnings = (emptyRoots) =>
  emptyRoots.map((root) => `the Storybook build at ${root} lists no story yet`);

/** A skipped story is reported, never hidden: `policy.SKIP_TAG` promises the report
 *  lists them, and a hole in the corpus that nothing mentions reads as coverage.
 *  @param {readonly string[]} skipped @returns {string[]} */
const skipWarnings = (skipped) =>
  skipped.length === 0
    ? []
    : [`${skipped.length} story(ies) skipped by ${SKIP_TAG}: ${skipped.join(', ')}`];

/** The stories for people to look at and never to hold, in a line of their own. Not a
 *  skip: {@link REVIEW_ONLY_TAG} keeps them out of the corpus on purpose, so they are no
 *  hole in it.
 *  @param {readonly string[]} reviewOnly @returns {string[]} */
const reviewOnlyNotes = (reviewOnly) =>
  reviewOnly.length === 0
    ? []
    : [
        `${reviewOnly.length} story(ies) review only (${REVIEW_ONLY_TAG}): ${reviewOnly.join(', ')}`,
      ];

/** A review-theme shot is taken for a person to look at and compared against nothing
 *  committed: handed to the comparer it would come back `added`, a missing baseline
 *  `accept` refuses to supply. So it is left out of the comparison, and the report says
 *  it was taken.
 *  @param {readonly CaptureResult[]} captures @returns {string[]} */
function reviewThemeNotes(captures) {
  const unjudged = captures.filter((capture) => isReviewTheme(capture.theme));
  if (unjudged.length === 0) return [];

  const themes = [...new Set(unjudged.map((capture) => capture.theme))];
  return [
    `${unjudged.length} variant(s) captured in review theme(s) ${themes.join(', ')} — compared against nothing, never baselined`,
  ];
}

/** The diff PNG per failing variant, in `summary.variants`' own worst-first order.
 *  `unchanged` rows never reach `summary.variants`, so nothing here carries a diff
 *  nobody will look at; a variant judged without a pixel comparison (`added`,
 *  `removed`, `errored`) has none to carry and is simply absent.
 *  @param {Summary} summary @param {readonly Comparison[]} results
 *  @returns {Map<string, Uint8Array>} */
function collectDiffs(summary, results) {
  const byKey = new Map(results.map((row) => [row.key, row.diff]));

  /** @type {Map<string, Uint8Array>} */
  const diffs = new Map();
  for (const variant of summary.variants) {
    const diff = byKey.get(variant.key);
    if (diff) diffs.set(variant.key, diff);
  }

  return diffs;
}

/** The run's output: the comment, one diff PNG per failing variant, and — last — the
 *  record. Every path comes from `policy.PATHS`.
 *
 *  `summary.json` is written last, not first, because it is the only artifact that
 *  describes the others: `stamp` is called immediately before it is serialised, which
 *  is what lets its `timing` cover writing the PNGs. Written first, as it once was, the
 *  run's own most expensive artifact-producing phase fell outside every number in it.
 *  @param {GateFs} fs
 *  `stamp` is REQUIRED, not optional. There is one caller and it always passes one,
 *  so an optional parameter bought nothing but a branch no test could reach — and a
 *  way for a future writer to drop the timing silently, which is the one failure this
 *  function must not have.
 *  @param {{ rootDir: string, summary: Summary,
 *            diffs: ReadonlyMap<string, Uint8Array>,
 *            stamp: () => void }} run
 *  @returns {Promise<void>} */
async function writeArtifacts(fs, { rootDir, summary, diffs, stamp }) {
  const at = under(rootDir);
  await fs.mkdir(at(PATHS.diffs), { recursive: true });

  // `renderSummaryMd` sees `summary` BEFORE `stamp` has run, so `summary.timing` is
  // undefined to it. It does not read the field today. Anything added here that wants a
  // timing must move below the stamp — the field is optional, so reading it early
  // yields `undefined` rather than an error, and would render a blank nobody notices.
  await fs.writeFile(at(PATHS.summaryMd), `${renderSummaryMd(summary)}\n`);

  for (const [key, diff] of diffs) {
    await fs.writeFile(path.join(at(PATHS.diffs), `${key}${PNG_SUFFIX}`), diff);
  }

  stamp();
  await fs.writeFile(at(PATHS.summaryJson), `${JSON.stringify(summary, null, 2)}\n`);
}

/**
 * A monotonic reading in milliseconds.
 *
 * `performance.now()` rather than `Date.now()`, because the number that matters is an
 * elapsed one and a wall clock can step sideways mid-run. This is node's clock and not
 * the page's — `determinism.mjs` pins `performance.now` inside the BROWSER so a story
 * cannot render a timestamp, and that init script never runs here.
 *
 * @returns {number} */
const now = () => performance.now();

/** @param {Summary} summary @returns {string} */
const verdictOf = (summary) =>
  summary.exitCode === EXIT.ok
    ? `no visual change across ${summary.counts.unchanged} variant(s)`
    : `${summary.variants.length} variant(s) need review — see the diffs in ${PATHS.diffs}`;

/** Capture the corpus and compare it against the committed baselines.
 *  @param {Deps} [deps] @param {Options} [opts] @returns {Promise<CommandResult>} */
export async function check(deps = defaultDeps(), opts = {}) {
  const { rootDir = REPO_ROOT, filter, allowHostMismatch = false } = opts;
  const at = under(rootDir);

  try {
    const { variants, skipped, reviewOnly, emptyRoots } = await readPlan(deps, at, opts);
    const committed = await readBaselines(deps.fs, at(PATHS.baselines));
    const baselines =
      filterNeedles(filter).length > 0
        ? coveredBaselines(committed, variants)
        : committed;

    const guard = await guardHost(deps, at, {
      allowHostMismatch,
      hasBaselines: baselines.size > 0,
    });
    if (guard.blocked) return broken(guard.message);

    const startedAt = now();
    const { captures, chromium } = await runCapture(deps, at, variants);
    const capturedAt = now();
    assertSane(captures);

    const judged = captures.filter((capture) => !isReviewTheme(capture.theme));
    const results = deps.compare({ captures: judged, baselines, env: deps.env });
    const comparedAt = now();

    const summary = buildSummary(results, { ...(await deps.host()), chromium });
    summary.warnings.push(
      ...guard.warnings,
      ...skipWarnings(skipped),
      ...reviewOnlyNotes(reviewOnly),
      ...reviewThemeNotes(captures),
      ...emptyBuildWarnings(emptyRoots),
    );

    await deps.writeArtifacts(deps.fs, {
      rootDir,
      summary,
      diffs: collectDiffs(summary, results),
      // Stamped by the writer, immediately before the record is serialised, so the
      // numbers in it describe the run that produced it rather than the run up to
      // the point it happened to be written. `reportMs` runs from the compare mark
      // because building the summary and collecting the diffs are report work too.
      stamp: () => {
        const reportedAt = now();
        summary.timing = {
          captureMs: Math.round(capturedAt - startedAt),
          compareMs: Math.round(comparedAt - capturedAt),
          reportMs: Math.round(reportedAt - comparedAt),
          totalMs: Math.round(reportedAt - startedAt),
        };
      },
    });

    return { exitCode: summary.exitCode, message: verdictOf(summary), summary };
  } catch (cause) {
    return broken(messageOf(cause));
  }
}

/** @param {readonly CaptureResult[]} results @returns {string} */
const keysOf = (results) => results.map((result) => result.key).join(', ');

/** The shots this run is allowed to commit, keyed by variant.
 *
 *  A variant that failed to capture takes the whole accept down rather than being
 *  skipped: the alternative is a baseline set that is silently one story short, and the
 *  next `check` reports that story as `removed` with nothing to say why. A variant axe
 *  found a violation in is refused the same way: baselining it is the one move that
 *  makes the differ stop mentioning the violation.
 *  @param {readonly CaptureResult[]} captures @returns {Map<string, Uint8Array>} */
function acceptableShots(captures) {
  const failed = captures.filter(
    (result) => result.bucket === 'errored' || !result.bytes,
  );
  if (failed.length > 0) {
    throw new Error(
      `${failed.length} variant(s) did not capture cleanly (${keysOf(failed)}) — nothing was written`,
    );
  }
  const violating = captures.filter((result) => result.bucket === 'a11y');
  if (violating.length > 0) {
    throw new Error(
      `${violating.length} variant(s) have axe violations (${keysOf(violating)}) — nothing was written`,
    );
  }

  return new Map(
    captures.map((result) => [result.key, /** @type {Uint8Array} */ (result.bytes)]),
  );
}

/** @param {Iterable<Uint8Array | undefined>} shots @returns {number} */
const sumBytes = (shots) =>
  [...shots].reduce((total, shot) => total + (shot?.length ?? 0), 0);

/** @param {GateFs} fs @param {string} dir @param {ReadonlyMap<string, Uint8Array>} shots
 *  @param {readonly string[]} pruned @returns {Promise<void>} */
async function writeBaselines(fs, dir, shots, pruned) {
  await fs.mkdir(dir, { recursive: true });

  for (const [key, bytes] of shots) {
    await fs.writeFile(path.join(dir, `${key}${PNG_SUFFIX}`), bytes);
  }
  for (const key of pruned) {
    await fs.rm(path.join(dir, `${key}${PNG_SUFFIX}`));
  }
}

/** Whether a shot differs from its committed baseline beyond `THRESHOLDS` — the very
 *  comparison `check` runs, strictness included, so a baseline `check` calls `unchanged`
 *  is one `accept` leaves alone. A pair the comparer cannot decode is a change too: a
 *  baseline that is not a readable PNG is exactly one worth rewriting.
 *  @param {Uint8Array} baseline @param {Uint8Array} shot @param {boolean} strict
 *  @returns {boolean} */
function differs(baseline, shot, strict) {
  try {
    return !comparePixels(baseline, shot, { strict }).pass;
  } catch {
    return true;
  }
}

/** @typedef {{ added: Map<string, Uint8Array>, changed: Map<string, Uint8Array>,
 *              unchanged: string[] }} Classified */

/** Each shot against the baseline it would replace. Only `added` and `changed` are
 *  written: rewriting an `unchanged` one turns render noise under the thresholds into a
 *  git change that `check` itself would never have reported.
 *  @param {ReadonlyMap<string, Uint8Array>} shots
 *  @param {ReadonlyMap<string, Uint8Array>} existing @param {boolean} strict
 *  @returns {Classified} */
function classifyShots(shots, existing, strict) {
  /** @type {Classified} */
  const classified = { added: new Map(), changed: new Map(), unchanged: [] };
  for (const [key, shot] of shots) {
    const baseline = existing.get(key);
    if (!baseline) classified.added.set(key, shot);
    else if (differs(baseline, shot, strict)) classified.changed.set(key, shot);
    else classified.unchanged.push(key);
  }

  return classified;
}

/** @param {Classified} classified @param {number} pruned @returns {string} */
const acceptMessage = ({ added, changed, unchanged }, pruned) =>
  `accepted ${added.size + changed.size + unchanged.length} baseline(s): ` +
  `${added.size} new, ${changed.size} changed, ${unchanged.length} unchanged, ` +
  `pruned ${pruned}`;

/** Why `accept` refuses an opt-in, or null: it has no honest use for either.
 *  @param {Options} opts @returns {string | null} */
function refusedOptIn({ includeReviewOnly = false, reviewThemes = [] }) {
  if (includeReviewOnly) return `a ${REVIEW_ONLY_TAG} story`;
  if (reviewThemes.length > 0) return `a review theme (${reviewThemes.join(', ')})`;

  return null;
}

/** A review-only story and a review theme are never baselined, and neither half of this
 *  is the other's spare: the opt-ins are refused, and the plan is then read for a story
 *  carrying the tag or a variant in a review theme anyway, because the planner is an
 *  injected edge and the options are not the only way one could arrive.
 *  @param {Plan} plan @param {Options} opts @throws {Error} */
function assertBaselineable({ variants, reviewOnly }, opts) {
  const optIn = refusedOptIn(opts);
  if (optIn) {
    throw new Error(
      `${optIn} is captured for a person to look at, never baselined — accept takes no such opt-in, and nothing was written`,
    );
  }

  const held = new Set(reviewOnly);
  const offenders = variants.filter(
    ({ id, theme }) => held.has(id) || isReviewTheme(theme),
  );
  if (offenders.length > 0) {
    throw new Error(
      `${offenders.map(({ key }) => key).join(', ')} is review only and never baselined — nothing was written`,
    );
  }
}

/** Capture the corpus and commit it as the new baseline set.
 *
 *  Nothing is written until every shot is in hand and every budget has been cleared: a
 *  half-written baseline set is worse than none, because the next `check` reports its
 *  gaps as changes to a UI nobody touched. Only what moved is written: see
 *  {@link classifyShots}.
 *  @param {Deps} [deps] @param {Options} [opts] @returns {Promise<CommandResult>} */
export async function accept(deps = defaultDeps(), opts = {}) {
  const { rootDir = REPO_ROOT, filter } = opts;
  const at = under(rootDir);

  try {
    const plan = await readPlan(deps, at, { filter });
    assertBaselineable(plan, opts);
    const { variants } = plan;
    const { captures, chromium } = await runCapture(deps, at, variants);
    assertSane(captures);

    const shots = acceptableShots(captures);
    const existing = await readBaselines(deps.fs, at(PATHS.baselines));
    const classified = classifyShots(shots, existing, isStrict(deps.env));
    const written = new Map([...classified.added, ...classified.changed]);
    const unclaimed = [...existing.keys()].filter((key) => !shots.has(key));

    // Under `--filter` the run covers part of the corpus by design, so a baseline it did
    // not capture is out of scope rather than orphaned — pruning on a filtered run would
    // delete most of the committed set and call it a cleanup. Those survivors still
    // count against the corpus budget, because they are still what lands in git, and so
    // does every baseline kept unchanged.
    const pruned = filter ? [] : unclaimed;
    const retained = filter ? unclaimed : [];
    const kept = [...classified.unchanged, ...retained].map((key) => existing.get(key));
    assertWithinBudget(written, sumBytes(kept));

    await writeBaselines(deps.fs, at(PATHS.baselines), written, pruned);
    // Stamped even when nothing was written: every variant was captured and compared on
    // this host and browser, so the stamp is true of the whole set.
    const stamp = { ...(await deps.host()), chromium };
    await deps.fs.writeFile(at(PATHS.baselineEnv), `${JSON.stringify(stamp, null, 2)}\n`);

    return {
      exitCode: EXIT.ok,
      message: acceptMessage(classified, pruned.length),
      written: [...written.keys()],
      pruned,
    };
  } catch (cause) {
    return broken(messageOf(cause));
  }
}
