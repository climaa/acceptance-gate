/**
 * An App Router app's routes and where each one's loading, error and not-found
 * boundary comes from, read from its file list alone (no build, no import).
 *
 * A route is a directory holding a `page` file. Its URL drops route groups
 * (`(site)`); a parallel slot (`@modal`), an intercepting route (`(.)shot`) and a
 * private folder (`_screens`) are not routes of their own, so nothing under one
 * is listed. A boundary is `own` when the route's directory has the file,
 * `inherited` when an ancestor directory has it (it wraps every segment below),
 * and `none` otherwise.
 */
import type { BoundarySource } from '../gaps.ts';

export interface RouteState {
  route: string;
  /** Absent where the router has no loading file (Pages Router, Expo Router). */
  loading?: BoundarySource;
  error: BoundarySource;
  notFound: BoundarySource;
}

const PAGE = /^page\.(tsx|ts|jsx|js|mdx)$/;
const BOUNDARY = {
  loading: /^loading\.(tsx|ts|jsx|js)$/,
  error: /^(error|global-error)\.(tsx|ts|jsx|js)$/,
  notFound: /^not-found\.(tsx|ts|jsx|js)$/,
} as const;

const isSkipped = (segment: string) =>
  segment.startsWith('@') || segment.startsWith('_') || /^\(\.+\)/.test(segment);
const isGroup = (segment: string) => /^\([^.].*\)$/.test(segment);

/** `(site)/blog/[slug]` → `/blog/[slug]`. */
function urlOf(dir: string[]): string {
  return `/${dir.filter((segment) => !isGroup(segment)).join('/')}`;
}

function sourceOf(dir: string[], dirsWith: ReadonlySet<string>): BoundarySource {
  if (dirsWith.has(dir.join('/'))) return 'own';
  for (let depth = dir.length - 1; depth >= 0; depth -= 1) {
    if (dirsWith.has(dir.slice(0, depth).join('/'))) return 'inherited';
  }
  return 'none';
}

/** The directories holding a file whose name matches `pattern`, as `a/b` (`''` for the root). */
function dirsMatching(files: readonly string[][], pattern: RegExp): Set<string> {
  return new Set(
    files
      .filter((parts) => pattern.test(String(parts.at(-1))))
      .map((parts) => parts.slice(0, -1).join('/')),
  );
}

/** One route's page: its URL, its file, and the directory that holds it. */
export interface RoutePage {
  route: string;
  file: string;
  dir: string[];
}

/** The page of every route in `files` (paths relative to the app's `app/` directory), sorted by URL. */
export function routePages(files: readonly string[]): RoutePage[] {
  return (
    files
      .map((file) => ({ file, parts: file.split('/') }))
      .map(({ file, parts }) => ({
        file,
        name: String(parts.at(-1)),
        dir: parts.slice(0, -1),
      }))
      .filter(({ name, dir }) => PAGE.test(name) && !dir.some(isSkipped))
      .map(({ file, dir }) => ({ route: urlOf(dir), file, dir }))
      // Each page has its own directory, so two routes never share a URL.
      .sort((a, b) => (a.route < b.route ? -1 : 1))
  );
}

/** Every route in `files` (paths relative to the app's `app/` directory), sorted by URL. */
export function routeStates(files: readonly string[]): RouteState[] {
  const parts = files.map((file) => file.split('/'));
  const boundaries = {
    loading: dirsMatching(parts, BOUNDARY.loading),
    error: dirsMatching(parts, BOUNDARY.error),
    notFound: dirsMatching(parts, BOUNDARY.notFound),
  };
  return routePages(files).map(({ route, dir }) => ({
    route,
    loading: sourceOf(dir, boundaries.loading),
    error: sourceOf(dir, boundaries.error),
    notFound: sourceOf(dir, boundaries.notFound),
  }));
}

const SCRIPT = /\.(tsx|ts|jsx|js)$/;

/**
 * A Pages Router app's routes, from its file list relative to `pages/`. Every page
 * file is a route, `index` naming its directory; `_app`, `_document`, `_error`,
 * `404`, `500` and anything under `api/` are not. The router has one error page
 * and one not-found page, both at the root, so a route inherits them or has none:
 * `_error` or `500` covers errors, `404` covers a miss. It has no loading file.
 */
export function pagesRouteStates(files: readonly string[]): RouteState[] {
  const PAGE_FILE = /\.(tsx|ts|jsx|js|mdx)$/;
  const SPECIAL = /^(_app|_document|_error|404|500)$/;
  const root = new Set(
    files.filter((f) => !f.includes('/')).map((f) => f.replace(PAGE_FILE, '')),
  );
  const fromRoot = (has: boolean): BoundarySource => (has ? 'inherited' : 'none');
  const error = fromRoot(root.has('_error') || root.has('500'));
  const notFound = fromRoot(root.has('404'));
  return files
    .filter((f) => PAGE_FILE.test(f) && !f.startsWith('api/'))
    .map((f) => f.replace(PAGE_FILE, '').split('/'))
    .filter((parts) => !(parts.length === 1 && SPECIAL.test(parts[0]!)))
    .filter((parts) => !parts.some((part) => part.startsWith('_')))
    .map((parts) => ({
      route: `/${(parts.at(-1) === 'index' ? parts.slice(0, -1) : parts).join('/')}`,
      error,
      notFound,
    }))
    .sort((a, b) => (a.route < b.route ? -1 : 1));
}

/** A screen's own `ErrorBoundary` export, else any `_layout` above it (its own directory's included). */
function expoError(
  own: boolean,
  dir: string[],
  layouts: ReadonlySet<string>,
): BoundarySource {
  if (own) return 'own';
  return coveredFrom(dir, layouts);
}

/** Inherited when the directory or one above it has the file: no screen owns a layout or a `+not-found`. */
function coveredFrom(dir: string[], dirsWith: ReadonlySet<string>): BoundarySource {
  return sourceOf(dir, dirsWith) === 'none' ? 'none' : 'inherited';
}

/** An Expo Router file that is not a screen: a layout, a not-found or HTML shell, an API route. */
const EXPO_SPECIAL = /^(_layout|\+not-found|\+html|\+native-intent)$|\+api$/;

/**
 * An Expo Router app's routes, from its file list relative to `app/`. Every script
 * file is a screen, `index` naming its directory, and route groups drop out of
 * the URL. A screen's error boundary is its own when its file exports
 * `ErrorBoundary`, inherited when an ancestor `_layout` does, and none otherwise;
 * its not-found is inherited from a `+not-found` in its directory or above, since
 * no screen owns one. Expo Router has no loading file, so
 * no route carries one. `exportsErrorBoundary` names the files (relative to
 * `app/`) whose source exports it: reading a file is the caller's business.
 */
export function expoRouteStates(
  files: readonly string[],
  exportsErrorBoundary: ReadonlySet<string>,
): RouteState[] {
  const parts = files.filter((f) => SCRIPT.test(f)).map((f) => f.split('/'));
  const stem = (p: string[]) => String(p.at(-1)).replace(SCRIPT, '');
  const layoutsWithBoundary = new Set(
    parts
      .filter((p) => stem(p) === '_layout' && exportsErrorBoundary.has(p.join('/')))
      .map((p) => p.slice(0, -1).join('/')),
  );
  const notFound = new Set(
    parts.filter((p) => stem(p) === '+not-found').map((p) => p.slice(0, -1).join('/')),
  );
  return parts
    .filter((p) => !EXPO_SPECIAL.test(stem(p)))
    .map((p) => {
      const dir = p.slice(0, -1);
      const segments = stem(p) === 'index' ? dir : [...dir, stem(p)];
      return {
        route: urlOf(segments),
        error: expoError(exportsErrorBoundary.has(p.join('/')), dir, layoutsWithBoundary),
        notFound: coveredFrom(dir, notFound),
      };
    })
    .sort((a, b) => (a.route < b.route ? -1 : 1));
}

/** Whether a module's source exports `ErrorBoundary`, declared or re-exported. */
export function exportsErrorBoundary(source: string): boolean {
  return (
    /export\s+(?:async\s+)?(?:function|const|let|var|class)\s+ErrorBoundary\b/.test(
      source,
    ) || /export\s*\{[^}]*\bErrorBoundary\b[^}]*\}/.test(source)
  );
}

type Tally = { own: number; inherited: number; none: number };

function tally(
  routes: readonly RouteState[],
  key: 'loading' | 'error' | 'notFound',
): Tally {
  const counts: Tally = { own: 0, inherited: 0, none: 0 };
  for (const route of routes) {
    const source = route[key];
    if (source !== undefined) counts[source] += 1;
  }
  return counts;
}

/** The counts the Visual dimension carries for an App Router app's routes. */
export function routeSummary(routes: readonly RouteState[]) {
  return {
    total: routes.length,
    loading: tally(routes, 'loading'),
    error: tally(routes, 'error'),
    notFound: tally(routes, 'notFound'),
  };
}

/** The counts for a router with no loading file: Pages Router, Expo Router. */
export function errorSummary(routes: readonly RouteState[]) {
  return {
    total: routes.length,
    error: tally(routes, 'error'),
    notFound: tally(routes, 'notFound'),
  };
}
