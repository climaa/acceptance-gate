/**
 * The SuperClaude prompts a census row copies. Each fixes one gap and nothing
 * else, named by the workspace path the reader's own checkout has, so a child's
 * census hands out the child's paths.
 *
 * One sentence per gap kind, because each kind is a different piece of work:
 * a test, a story and its tile, a route boundary, a board's exports, a coverage
 * run. The two parts an agent may not finish alone say so in the prompt: a
 * baseline is accepted after a pixel review, and a `.feature` is a product
 * requirement the owner reviews before any step is written.
 */
import { BOARD_CHECK } from './gaps.ts';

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

/** What a gap row carries that its prompt needs. */
export interface PromptedGap {
  kind: string;
  /** The thing that is missing: a file, a story id, a component, `route:state`, a board stem. */
  subject: string;
  title: string;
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
  const cut = subject.lastIndexOf(':');
  const route = subject.slice(0, cut);
  const state = subject.slice(cut + 1);
  return state === 'loading'
    ? loadingPrompt(path, [route])
    : boundaryPrompt(path, route, state);
}

type Prompter = (gap: PromptedGap, path: string) => string;

const PROMPTS: Readonly<Record<string, Prompter>> = {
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
    `/sc:implement draft one acceptance scenario for ${path} in apps/e2e/features/acceptance: stop for owner review of the .feature before writing any step`,
};

/**
 * The prompt a gap row copies. A kind this module does not know still copies a
 * prompt that names the gap, so a new kind never leaves a row without one.
 */
export function gapPrompt(gap: PromptedGap, path: string): string {
  const prompter = PROMPTS[gap.kind];
  return prompter
    ? prompter(gap, path)
    : `/sc:implement close the census gap "${gap.title}" (${gap.kind}) in ${path}`;
}
