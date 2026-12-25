// @ts-check
//
// `storybook-static/index.json` → the list of variants the capture loop shoots. Pure:
// no filesystem, no browser, no import outside `./policy.mjs`, so the whole enumeration
// is unit-testable against a fixture string.
//
// Every rule here fails loudly. A differ that quietly captures fewer stories than the
// build contains reports a green gate over an unexamined UI, which is worse than no
// gate at all — so a malformed index, a story outside the tier folders and a build with
// no stories in it all throw instead of shrinking the plan.

import {
  ABSENT_TAG,
  ALL_VIEWPORTS_TAG,
  FULLPAGE_TAG,
  LOCALES,
  LOCALES_TAG,
  MOBILE_ABSENT_TAG,
  MOBILE_ONLY_TAG,
  REVIEW_ONLY_TAG,
  REVIEW_THEMES,
  MODES,
  SKIP_TAG,
  TIERS,
  UNMEASURED_TAG,
  VIEWPORTS,
  tierOf,
  variantKey,
  isReviewTheme,
} from './policy.mjs';

/** @typedef {import('./policy.mjs').Tier} Tier */
/** @typedef {import('./policy.mjs').ViewportName} ViewportName */
/** @typedef {import('./policy.mjs').CaptureTheme} CaptureTheme */
/** @typedef {{ tier: Tier, viewport: ViewportName, theme: CaptureTheme }} Mode */

/** An entry of `index.json`, narrowed to the fields the differ reads, and the
 *  Storybook build it was read from when the caller named one.
 *  @typedef {{ id: string, title: string, type: string, importPath: string,
 *              tags: readonly string[], root?: string }} IndexEntry */

/** One cell of the capture matrix for one story: everything `capture.mjs` needs to
 *  take the shot and name the file it writes. `locale` only on a {@link LOCALES_TAG}
 *  story; `root` is the build that serves it, when its entry named one; `absent` is
 *  the tag declaring that this cell draws nothing ({@link ABSENT_TAG}, or
 *  {@link MOBILE_ABSENT_TAG} on a mobile cell) or null, and `unmeasured` the tag
 *  declaring that it draws nothing the ledger measures ({@link UNMEASURED_TAG}) or
 *  null; both are read by the ledger and never by the shot.
 *  @typedef {{ id: string, tier: Tier, viewport: ViewportName, theme: CaptureTheme,
 *              locale?: string, fullPage: boolean, absent: string | null,
 *              unmeasured: string | null, key: string, root?: string }} PlannedVariant */

/** The gate is broken: the corpus could not be enumerated at all. Its own class because
 *  the CLI answers it differently from a diff — a diff means the UI changed and the
 *  report is worth reading; this means the run never had a corpus, and no verdict from
 *  it means anything. */
export class IndexError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'IndexError';
  }
}

const VIEWPORT_NAMES = /** @type {readonly ViewportName[]} */ (Object.keys(VIEWPORTS));

/** @param {unknown} value */
const isRecord = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** @param {unknown} value */
const isFilledString = (value) => typeof value === 'string' && value.length > 0;

/** @param {IndexEntry} entry */
const isSkipped = (entry) => entry.tags.includes(SKIP_TAG);

/** @param {IndexEntry} entry */
const isReviewOnly = (entry) => entry.tags.includes(REVIEW_ONLY_TAG);

/** @param {unknown} entry @param {string} key the entry's key in `entries` */
function readEntry(entry, key) {
  if (!isRecord(entry)) throw new IndexError(`index entry ${key} is not an object`);

  const {
    id,
    title,
    type,
    importPath,
    tags = [],
  } = /** @type {Record<string, unknown>} */ (entry);
  const strings = { id, title, type, importPath };
  for (const [field, value] of Object.entries(strings)) {
    if (!isFilledString(value)) {
      throw new IndexError(`index entry ${key} has no ${field}`);
    }
  }
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) {
    throw new IndexError(`index entry ${key} has tags that are not strings`);
  }

  return /** @type {IndexEntry} */ ({ ...strings, tags });
}

/** Parse and shape-validate the *text* of `storybook-static/index.json`.
 *
 *  Entries come back as written, docs included: which types are captured is policy the
 *  caller applies, not something the parser decides. `root`, when given, is the build
 *  the text was read from, carried on every entry so its variants are shot against it.
 *  `allowEmpty` reads a build with no entries as none rather than refusing it: for a
 *  build after the first, whose package may have no story yet. The first build is
 *  never read so, and the plan still refuses a run with no story at all.
 *  @param {unknown} json the file's contents
 *  @param {string} [root]
 *  @param {{ allowEmpty?: boolean }} [options]
 *  @returns {IndexEntry[]}
 *  @throws {IndexError} on anything that is not a Storybook index, or an empty one */
export function readIndex(json, root, { allowEmpty = false } = {}) {
  if (typeof json !== 'string') {
    throw new IndexError('index.json was not read as text');
  }

  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch (cause) {
    throw new IndexError(
      `index.json is not JSON: ${/** @type {Error} */ (cause).message}`,
    );
  }

  const entries = isRecord(parsed) ? parsed.entries : undefined;
  if (!isRecord(entries)) {
    throw new IndexError('index.json has no `entries` object');
  }

  const keys = Object.keys(entries);
  if (keys.length === 0 && allowEmpty) return [];
  if (keys.length === 0) {
    throw new IndexError('index.json lists no entries — the Storybook build is empty');
  }

  const read = keys.map((key) => readEntry(entries[key], key));
  return root === undefined ? read : read.map((entry) => ({ ...entry, root }));
}

/** The viewports a story's tags put it at instead of its tier's, or null for the
 *  tier's own. Both overrides at once contradict each other, and picking one would
 *  drop a baseline a reader asked for.
 *  @param {IndexEntry} entry @returns {readonly ViewportName[] | null} */
function viewportOverride(entry) {
  const all = entry.tags.includes(ALL_VIEWPORTS_TAG);
  const mobileOnly = entry.tags.includes(MOBILE_ONLY_TAG);
  if (all && mobileOnly) {
    throw new IndexError(
      `story ${entry.id} carries both ${ALL_VIEWPORTS_TAG} and ${MOBILE_ONLY_TAG}`,
    );
  }
  if (all) return VIEWPORT_NAMES;

  return mobileOnly ? ['mobile'] : null;
}

/** The matrix cells one story is captured in. `MODES` is the default — `TIER_VIEWPORTS`
 *  is already folded into it — and a viewport override replaces the viewport axis
 *  alone: {@link ALL_VIEWPORTS_TAG} widens it, so a molecule with a container query is
 *  captured at both widths without its whole tier being promoted, and
 *  {@link MOBILE_ONLY_TAG} narrows it to the phone, so a native component is never
 *  shot at desktop. Neither gives a story a theme it does not have.
 *
 *  `reviewThemes` widens the theme axis alone, after the gate's two: every viewport the
 *  story is captured at is captured in each of them as well.
 *  @param {Tier} tier @param {readonly ViewportName[] | null} viewports
 *  @param {readonly string[]} reviewThemes @returns {Mode[]} */
function modesFor(tier, viewports, reviewThemes) {
  const tierModes = MODES.filter((mode) => mode.tier === tier);
  const own = [...new Set(tierModes.map((mode) => mode.viewport))];
  const themes = [...new Set(tierModes.map((mode) => mode.theme)), ...reviewThemes];
  return (viewports ?? own).flatMap((viewport) =>
    themes.map((theme) => ({ tier, viewport, theme })),
  );
}

/** The modes again, once per locale for a {@link LOCALES_TAG} story — and untouched
 *  otherwise, so an unlisted story's cells carry no `locale` field at all.
 *  @param {Mode[]} modes @param {boolean} listed
 *  @returns {(Mode & { locale?: string })[]} */
function localesFor(modes, listed) {
  if (!listed) return modes;

  return modes.flatMap((mode) => LOCALES.map((locale) => ({ ...mode, locale })));
}

/** The tag declaring that a story draws nothing at `viewport`, or null.
 *  @param {readonly string[]} tags @param {ViewportName} viewport
 *  @returns {string | null} */
function absenceTag(tags, viewport) {
  if (tags.includes(ABSENT_TAG)) return ABSENT_TAG;
  if (viewport === 'mobile' && tags.includes(MOBILE_ABSENT_TAG)) return MOBILE_ABSENT_TAG;
  return null;
}

/** @param {IndexEntry} entry @param {readonly string[]} reviewThemes
 *  @returns {PlannedVariant[]} */
function variantsOf(entry, reviewThemes) {
  const tier = tierOf(entry.importPath);
  if (tier === null) {
    // The boundaries lint should have caught this upstream. Assigning the story to a
    // tier anyway would give it a baseline filename that claims a layer it is not in,
    // and the first reader to trust that name is misled by it.
    throw new IndexError(
      `story ${entry.id} sits outside packages/{ui,ui-extend,ui-native}/src/{${TIERS.join(',')}} and every app route tree: ${entry.importPath}`,
    );
  }

  const fullPage = entry.tags.includes(FULLPAGE_TAG);
  const modes = modesFor(tier, viewportOverride(entry), reviewThemes);
  const root = entry.root === undefined ? {} : { root: entry.root };
  return localesFor(modes, entry.tags.includes(LOCALES_TAG)).map((mode) => ({
    ...mode,
    id: entry.id,
    fullPage,
    absent: absenceTag(entry.tags, mode.viewport),
    unmeasured: entry.tags.includes(UNMEASURED_TAG) ? UNMEASURED_TAG : null,
    key: variantKey({ ...mode, id: entry.id }),
    ...root,
  }));
}

/** Every story id that two builds both claim. Storybook keeps ids unique inside one
 *  build, never across two, and two stories under one id would write one baseline.
 *  @param {readonly IndexEntry[]} stories @returns {string[]} */
function sharedIds(stories) {
  const rootsById = new Map();
  for (const { id, root } of stories) {
    rootsById.set(id, new Set([...(rootsById.get(id) ?? []), root]));
  }

  return [...rootsById].filter(([, roots]) => roots.size > 1).map(([id]) => id);
}

/** The review themes a caller asked for, refused whole if any is not one: a gate theme
 *  asked for twice would be shot twice under one key, and a misspelt one would reach the
 *  page as a `data-theme` no block of the stylesheet answers — a light shot under another
 *  name.
 *  @param {readonly string[]} themes @returns {string[]} */
function readReviewThemes(themes) {
  const unknown = themes.filter((theme) => !isReviewTheme(theme));
  if (unknown.length > 0) {
    throw new Error(
      `${unknown.join(', ')} is not a review theme (${REVIEW_THEMES.join(', ') || 'this repository has none'}) — nothing was planned`,
    );
  }

  return [...new Set(themes)];
}

/** The capture plan for a whole index: every variant to shoot, plus the stories held
 *  back by {@link SKIP_TAG} and by {@link REVIEW_ONLY_TAG} so the report can list them
 *  instead of leaving a hole no reader can see. The skip *reason* is not here — it lives
 *  on the story, where the Wave 2 lint rule requires it.
 *
 *  Both holdbacks are applied before `variantsOf`, so a held story never costs the run
 *  its plan whatever its path says. Both lists name every story that carries their tag,
 *  including one the caller asked to plan anyway: a capture nothing announced is exactly
 *  what `accept` has to be able to refuse. A story carrying both tags is captured by
 *  nothing: {@link SKIP_TAG} says it cannot be shot at all, which no opt-in overrides.
 *  @param {readonly IndexEntry[]} entries
 *  @param {{ includeReviewOnly?: boolean, reviewThemes?: readonly string[] }} [options]
 *    `includeReviewOnly` plans the review-only stories too, across their tier's matrix.
 *    `reviewThemes` captures every planned story in those of {@link REVIEW_THEMES} as
 *    well as in the gate's two. The console sets them; the gate never does.
 *  @returns {{ variants: PlannedVariant[], skipped: string[], reviewOnly: string[] }}
 *  @throws {IndexError} if the build contains no stories, one the matrix cannot place,
 *    or one id two builds both list */
export function planCaptures(
  entries,
  { includeReviewOnly = false, reviewThemes = [] } = {},
) {
  const stories = entries.filter((entry) => entry.type === 'story');
  if (stories.length === 0) {
    throw new IndexError('index.json lists no stories — only docs pages were built');
  }
  const shared = sharedIds(stories);
  if (shared.length > 0) {
    throw new IndexError(
      `more than one Storybook build lists ${shared.join(', ')}; a story id names one story`,
    );
  }

  const looks = readReviewThemes(reviewThemes);
  const planned = stories.filter(
    (entry) => !isSkipped(entry) && (includeReviewOnly || !isReviewOnly(entry)),
  );

  return {
    variants: planned.flatMap((entry) => variantsOf(entry, looks)),
    skipped: stories.filter(isSkipped).map((entry) => entry.id),
    reviewOnly: stories.filter(isReviewOnly).map((entry) => entry.id),
  };
}
