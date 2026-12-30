/**
 * The SuperClaude prompts a census row copies. Each fixes one gap and nothing
 * else, named by the workspace path the reader's own checkout has, so a child's
 * census hands out the child's paths.
 *
 * One sentence per gap kind, because each kind is a different piece of work:
 * a test, a story and its tile, a route boundary, a board's exports, a coverage
 * run, and in an audit a refactor, a deletion, an extraction or a broken cycle.
 * A baseline is accepted after a pixel review, which the prompt says. A new scenario
 * is a product requirement, so its prompt asks for it by name in the PR's body, with
 * its steps beside it: a `.feature` without them stops the whole suite.
 *
 * Three commands are not a gap's: `coveragePrompt`, `maintainabilityPrompt` and
 * `crapPrompt`, which a file's Coverage, Maintainability and CRAP pills in the
 * Files table copy for any file, whatever its figure. Nor is `targetPrompt`,
 * which a Health section's refactor target row copies, nor `mayShiftPrompt`, which
 * a line that may shift the page copies.
 */
import { BOARD_CHECK } from './gaps.ts';
import type { OpenUrl } from './layout-shift.ts';
import type { GapKind, MayShiftRow } from './measurement.ts';
import { readRecommendation } from './recommendation.ts';
import { readRouteState } from './route-gap.ts';

/** `a`, `a and b`, `a, b and c`. */
export const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * The prompt one row of "routes without loading" copies, and a single route's
 * `loading` gap: every route it names gets its own loading.tsx.
 */
export function loadingPrompt(path: string, routes: readonly string[]): string {
  return `/sc:implement add an own loading.tsx to ${path} for ${listed(routes)}: one in each route's directory under app/, each mirroring its page template with the Skeleton and Stack atoms; token-only styling, no mount animation`;
}

/**
 * The prompt one row of "routes without error" copies, for the routers whose
 * error boundary is not a per-route file: the Pages Router has one error page
 * for every route, an Expo Router screen exports its own or takes its layout's.
 */
export function errorPrompt(
  router: 'next-pages' | 'expo-router',
  path: string,
  routes: readonly string[],
): string {
  return router === 'next-pages'
    ? `/sc:implement add pages/_error.tsx to ${path}, the error page every route of its Pages Router falls back to (${listed(routes)}); token-only styling, no mount animation`
    : `/sc:implement give ${listed(routes)} in ${path} an error boundary: export ErrorBoundary from each screen under app/, or from the _layout above them; token-only styling, no mount animation`;
}

/**
 * The prompt a group of routes without metadata of their own copies, and a single
 * route's gap. It says what Next does with a page's `openGraph` and with a Client
 * Component, the two ways of following it that leave the page worse or do nothing.
 */
export function metadataPrompt(path: string, routes: readonly string[]): string {
  return `/sc:implement give ${listed(routes)} in ${path} metadata of ${routes.length === 1 ? 'its' : 'their'} own: export metadata from each page.tsx, or generateMetadata where it depends on the params, with a title and a description written for that page, openGraph with an image, twitter and the canonical address; use the app's own metadata helper where it has one. A page's openGraph replaces its layout's whole, image included, and a 'use client' page cannot export metadata, so keep page.tsx a Server Component that renders the client part`;
}

/**
 * The prompt an app with no `metadataBase` copies; `layout` is its outermost one. It
 * names the way out for an app meant to have none, which would otherwise be handed an
 * origin it decided not to state.
 */
export function metadataBasePrompt(path: string, layout: string): string {
  return `/sc:implement set metadataBase in ${inRepo(path, layout)}: the app's published origin as a URL, read from where the app already keeps it, so that a relative openGraph image and canonical resolve to it. If the app is meant to have none, set nothing and list ${path} in noMetadataBase in census.config.json, with the reason`;
}

/** What a gap row carries that its prompt needs. */
export interface PromptedGap {
  kind: string;
  /** The thing that is missing: a file, a story id, a component, `route:state`, a board stem. */
  subject: string;
  title: string;
  /** A layout-shift or slow-paint gap's open addresses, which neither its subject nor its title names. */
  urls?: readonly OpenUrl[];
  /** A scenario-not-run gap's scenarios, by name: its title only counts them. */
  scenarios?: readonly string[];
}

/** The work each missing part of a component or screen story asks for. */
const STORY_PART: Readonly<Record<string, string>> = {
  story: 'write its story',
  tile: 'draw its tile on the design board, named by its variant key',
  baseline:
    'have its baseline accepted through the accept-baselines workflow after a pixel review',
};

/** The work each failing board check asks for, keyed by BOARD_CHECK's own keys. */
const BOARD_WORK: Readonly<Record<string, string>> = {
  png: 'export its PNG into designs/exports/',
  json: 'write its scale .json beside the PNG',
  tiles: 'write its tile map',
  console: 'list it in visual-diff.config.json so the console opens it',
  screens: 'give every tile a screen story',
};

/** A component-incomplete title ends `: no story, no tile`; the parts, in that order. */
function missingParts(title: string): string[] {
  return [...title.matchAll(/\bno (story|tile|baseline)\b/g)].map((m) => m[1]!);
}

/** A board-incomplete title names its failing checks in BOARD_CHECK's words. */
function failingChecks(title: string): string[] {
  return Object.keys(BOARD_CHECK).filter((check) => title.includes(BOARD_CHECK[check]!));
}

/** The work as clauses, or the fallback when the title names none. */
const clauses = (work: readonly string[], fallback: string) =>
  work.length > 0 ? work.join('; ') : fallback;

/** A boundary file other than loading: error.tsx or not-found.tsx. */
function boundaryPrompt(path: string, route: string, state: string): string {
  return `/sc:implement add an own ${state}.tsx to ${path} for ${route}: in the route's directory under app/, built from the design system's atoms; token-only styling, no mount animation`;
}

function routeStatePrompt(path: string, subject: string): string {
  const { route, state } = readRouteState(subject);
  return state === 'loading'
    ? loadingPrompt(path, [route])
    : boundaryPrompt(path, route, state);
}

/** A workspace-relative path as the repository names it; a workspace at `.` adds nothing. */
const inRepo = (path: string, file: string) => (path === '.' ? file : `${path}/${file}`);

/**
 * The command a file's Coverage pill copies: unit tests with a coverage run,
 * in SuperClaude's `/sc:test` syntax, the file named by its path in the repository.
 */
export function coveragePrompt(path: string, file: string): string {
  return `/sc:test ${inRepo(path, file)} --type unit --coverage`;
}

/**
 * The command a file's Maintainability pill copies: a deep quality analysis, in
 * SuperClaude's `/sc:analyze` syntax, whose `quality` focus is the one that reads
 * code smells and maintainability; the file named by its path in the repository.
 */
export function maintainabilityPrompt(path: string, file: string): string {
  return `/sc:analyze ${inRepo(path, file)} --focus quality --depth deep`;
}

/**
 * The command a file's CRAP pill copies: a behaviour-preserving maintainability
 * pass, in SuperClaude's `/sc:improve` syntax, since CRAP falls as complexity is
 * extracted away; the file named by its path in the repository.
 */
export function crapPrompt(path: string, file: string): string {
  return `/sc:improve ${inRepo(path, file)} --type maintainability --safe`;
}

const MAY_SHIFT: Readonly<Record<MayShiftRow['cause'], (line: number) => string>> = {
  'image-without-size': (line) =>
    `the <img> at line ${line} may shift the page when it arrives, since it does not state both width and height: first check whether CSS already gives it its size, and only if it does not, reserve its space with the width and height of the image, keeping its proportions where CSS caps its width`,
  'suspense-without-fallback': (line) =>
    `the <Suspense> at line ${line} may shift the page when its content arrives, since its fallback draws nothing: first check whether CSS already holds that space or the content takes none, and only if neither is so, reserve it with a fallback of the content's size`,
};

/**
 * The command a line that may shift the page copies: a safe performance pass, in
 * SuperClaude's `/sc:improve` syntax. The line is a risk read in the code, which
 * does not see CSS, so it asks for that check before any change.
 */
export function mayShiftPrompt(path: string, { file, line, cause }: MayShiftRow): string {
  return `/sc:improve ${inRepo(path, file)} --type performance --safe ${MAY_SHIFT[cause](line)}`;
}

/** `file:subject`, split at the colon `at` finds: the last for a function, the first for a package. */
function split(subject: string, at: number): [string, string] {
  return [subject.slice(0, at), subject.slice(at + 1)];
}

/** A duplicate-block title's `<n> copies of <m> lines`, as a parenthesis; nothing when it has none. */
function copies(title: string): string {
  const found = /\d+ copies of \d+ lines/.exec(title);
  return found === null ? '' : ` (${found[0]})`;
}

function overCeilingPrompt(gap: PromptedGap, path: string): string {
  const [file, name] = split(gap.subject, gap.subject.lastIndexOf(':'));
  return `/sc:implement bring ${name} in ${inRepo(path, file)} under the cognitive complexity ceiling of 20: extract helpers, without changing its behaviour`;
}

function unusedDependencyPrompt(gap: PromptedGap, path: string): string {
  const [manifest, name] = split(gap.subject, gap.subject.indexOf(':'));
  return `/sc:implement remove ${name} from ${inRepo(path, manifest)}: nothing imports it; first check that no script or config runs it by name`;
}

function cyclePrompt(gap: PromptedGap, path: string): string {
  const files = gap.subject.split('>').map((file) => inRepo(path, file));
  return `/sc:implement break the import cycle ${files.join(' > ')}: move what they share into a module none of them imports back, without changing their behaviour`;
}

/** A tile-mismatch title ends `from its tile on <board>`; the board, or its board's generic name. */
const tileBoard = (title: string) => title.match(/ on (\S+)$/)?.[1] ?? 'its board';

function tileMismatchPrompt(gap: PromptedGap, path: string): string {
  return `/sc:implement make the screenshot ${gap.subject} and its tile on designs/${tileBoard(gap.title)}.pen draw the same state in ${path}: read the two side by side with the pixel-perfect-session skill on that variant key, then fix the story when it renders another state, or redraw the tile per designs/STANDARD.md when the board drew another; a new baseline is accepted only after a pixel review`;
}

/** `/blog/a reads 0.173 on mobile, where div > img moved`. */
const shifted = ({ url, value, viewport, moved }: OpenUrl) =>
  `${url} reads ${value} on ${viewport}${moved === undefined ? '' : `, where ${moved} moved`}`;

/**
 * The measurer's input for one route: its serve entry is the repository's own, so
 * the reader puts it in.
 */
const recheckInput = (route: string, urls: readonly OpenUrl[]) =>
  `{"serve": <the serve entry of the app>, "routes": ${JSON.stringify({ local: [route] })}, "asked": ${JSON.stringify(urls.map(({ url }) => url))}}`;

function layoutShiftPrompt({ subject, urls = [] }: PromptedGap, path: string): string {
  const read = urls.length === 0 ? '' : ` (${urls.map(shifted).join('; ')})`;
  return `/sc:implement keep ${subject} in ${path} still while its responses arrive late, at a layout shift of 0.1 or less${read}: an element named here is what moved, not what pushed it, so look for what arrives late before it with no space reserved, and reserve it. Re-check it locally from an acceptance-gate checkout: node apps/census/scripts/layout-shift.mjs --app ${path} --source local --root <this checkout> --in <in.json> --out <out.json>, where in.json holds ${recheckInput(subject, urls)} and the serve entry is in apps/census/serve.json or this checkout's census.config.json`;
}

/** `/blog/a takes 4.8 s on mobile, where its largest element is img.hero`. */
const painted = ({ url, value, viewport, largest }: OpenUrl) =>
  `${url} takes ${(value / 1000).toFixed(1)} s on ${viewport}${largest === undefined ? '' : `, where its largest element is ${largest}`}`;

/**
 * Analyse, then fix: the figure says the largest element is late, never why. The
 * causes named are the ones a clean load can show, since nothing was made late.
 */
function slowPaintPrompt({ subject, urls = [] }: PromptedGap, path: string): string {
  const read = urls.length === 0 ? '' : ` (${urls.map(painted).join('; ')})`;
  return `/sc:improve ${path} --type performance --safe ${subject} paints its largest element later than 4 s on a clean load${read}: first find why it is late (an image far larger than its box or loaded lazily, a font that holds the text back, data or a script the first paint waits for), then fix that cause alone, without changing what the page draws. Re-check it locally from an acceptance-gate checkout: node apps/census/scripts/layout-shift.mjs --app ${path} --source local --root <this checkout> --in <in.json> --out <out.json>, where in.json holds ${recheckInput(subject, urls)} and the serve entry is in apps/census/serve.json or this checkout's census.config.json; each address's paint is in out.json`;
}

/**
 * A `.feature` is a requirement, so the work is on the runner's side: its steps and
 * the lane that selects it. The text is never changed to make it run.
 */
function notRunPrompt({ subject, scenarios = [] }: PromptedGap): string {
  const named =
    scenarios.length === 0
      ? 'every scenario'
      : listed(scenarios.map((name) => `"${name}"`));
  return `/sc:implement run ${named} of ${subject} in a lane: write the steps it still lacks, then select it into the Playwright config it belongs to, by that config's tags or its list of features, and raise that lane's expected scenario count in the same PR. The .feature is a product requirement: leave its text and its tags as they are, and if it cannot run yet, say why and stop for owner review`;
}

/** One scenario that opens the route, whole: its text, its steps and the count. */
const unvisitedPrompt = ({ subject }: PromptedGap, path: string): string =>
  `/sc:implement add the acceptance scenario ${path} lacks: none opens ${subject}. Read the page and the features beside it, then write in Gherkin the one thing a reader comes to that route for, reached as a reader reaches it. A .feature is a product requirement: write it with its steps and the raised scenario count in the same PR, name it in the PR's body, and leave the scenarios already there as they are. If the route needs no scenario, propose its reason for noScenario in census's config instead`;

type Prompter = (gap: PromptedGap, path: string) => string;

const PROMPTS: Readonly<Record<GapKind, Prompter>> = {
  'unmeasured-workspace': (_, path) =>
    `/sc:implement measure coverage in ${path}: a vitest coverage run whose summary the census reads, beside the workspace's existing tests`,
  'uncovered-file': (gap, path) =>
    `/sc:implement add tests for ${path}/${gap.subject}: AAA unit tests that cover its lines, without changing its behaviour`,
  'component-incomplete': (gap, path) =>
    `/sc:implement complete ${gap.subject} in ${path}: ${clauses(
      missingParts(gap.title).map((part) => STORY_PART[part]!),
      'give it its story, its tile and its baseline',
    )}`,
  'story-missing': (gap, path) =>
    `/sc:implement add a story for ${gap.subject} in ${path}: one per variant, with its tile on the design board in the same PR`,
  'route-state-missing': (gap, path) => routeStatePrompt(path, gap.subject),
  'board-incomplete': (gap, path) =>
    `/sc:implement complete the design board ${gap.subject} in ${path}: ${clauses(
      failingChecks(gap.title).map((check) => BOARD_WORK[check]!),
      'export it, its scale .json and its tile map, and list it in the console',
    )}`,
  'app-unvisited': (_, path) =>
    `/sc:implement add one acceptance scenario for ${path} in apps/e2e/features/acceptance, with its steps and the raised scenario count in the same PR, and name it in the PR's body`,
  'over-ceiling': overCeilingPrompt,
  'dead-file': (gap, path) =>
    `/sc:implement delete ${inRepo(path, gap.subject)}: nothing imports it; first check that no script, config or entry point loads it by name`,
  'unused-dependency': unusedDependencyPrompt,
  'duplicate-block': (gap, path) =>
    `/sc:implement extract the block duplicated at ${inRepo(path, gap.subject)}${copies(gap.title)} into one shared function every copy calls, without changing their behaviour`,
  cycle: cyclePrompt,
  'acceptance-missing': (_, path) =>
    `/sc:implement set up an acceptance suite that visits ${path}: write its first scenario as a .feature, with its steps in the same PR, and name it in the PR's body`,
  'tile-mismatch': tileMismatchPrompt,
  'layout-shift': layoutShiftPrompt,
  'metadata-missing': (gap, path) => metadataPrompt(path, [gap.subject]),
  'metadata-base-missing': (gap, path) => metadataBasePrompt(path, gap.subject),
  'slow-paint': slowPaintPrompt,
  'scenario-not-run': notRunPrompt,
  'route-unvisited': unvisitedPrompt,
};

/**
 * The prompt a gap row copies. A kind this module does not know still copies a
 * prompt that names the gap, so a new kind never leaves a row without one.
 */
export function gapPrompt(gap: PromptedGap, path: string): string {
  const prompter = (PROMPTS as Readonly<Record<string, Prompter | undefined>>)[gap.kind];
  return prompter
    ? prompter(gap, path)
    : `/sc:implement close the census gap "${gap.title}" (${gap.kind}) in ${path}`;
}

/**
 * The command a refactor target row copies, in SuperClaude's syntax, from
 * fallow's whole recommendation as `readRecommendation` reads it: the row
 * shortens it, the prompt keeps what the row drops, such as the file a hidden
 * coupling pairs with. The path is already the repository's. A sentence the
 * reader does not know is handed on verbatim; a target without one gets the
 * Maintainability pill's analysis.
 */
export function targetPrompt(file: string, recommendation: string | undefined): string {
  const read = readRecommendation(recommendation);
  const improve = `/sc:improve ${file} --type maintainability --safe`;
  switch (read.kind) {
    case 'none':
      return maintainabilityPrompt('.', file);
    case 'unused-exports':
      return read.count === 1
        ? `/sc:cleanup ${file} --type code --safe remove its unused export: nothing imports it; first check that no script or config uses it by name`
        : `/sc:cleanup ${file} --type code --safe remove its ${read.count} unused exports: nothing imports them; first check that no script or config uses them by name`;
    case 'coupling':
      return `${improve} it changed with a file named ${read.partner} in ${read.commits} commits (${read.share}) without importing it: make the dependency explicit or move the shared logic into one module, without changing behaviour`;
    case 'split':
      return `${improve} split its ${read.lines} lines into smaller modules (${read.dependents} dependents amplify every change), keeping its exports and behaviour`;
    case 'untested':
      return coveragePrompt('.', file);
    case 'other':
      return `/sc:improve ${file} --safe ${read.text}`;
  }
}
