/**
 * Which URLs of an app are measured, and which route each one answers for.
 *
 * Known URLs are the sitemap's, the config's `paths` and every route with no
 * parameter. An address is not always its route: a site may answer `/` with
 * `/[locale]`, so the path the server says it matched wins over the URL's own.
 * Nothing here asks a server anything.
 */

/** What one side (production, or a local build) says about its own pages. */
export interface SidePages {
  /** The routes in that side's code. Absent: its commit is not known. */
  routes?: readonly string[];
  /** The paths its own sitemap lists. */
  sitemap: readonly string[];
}

const segmentsOf = (path: string) => path.split('/').filter(Boolean);

/** A path with no query and no trailing slash: what two spellings of one page share. */
const plain = (path: string) => `/${segmentsOf(path.split(/[?#]/)[0]!).join('/')}`;

function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The path of every `<loc>`, whatever origin the sitemap prints; none when it has none. */
export function sitemapPaths(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)]
    .map(([, loc]) => URL.parse(loc!)?.pathname)
    .filter((path) => path !== undefined);
}

/** Whether a route takes a parameter, so its name alone is no address. */
const isParameterised = (route: string) => route.includes('[');

/** Every known URL once. The sitemap goes first: it has the spelling that does not redirect. */
export function knownUrls(
  routes: readonly string[],
  sitemap: readonly string[],
  paths: readonly string[] = [],
): string[] {
  const all = [...sitemap, ...paths, ...routes.filter((r) => !isParameterised(r))];
  const byPage = new Map<string, string>();
  for (const url of all) {
    const [path, query] = url.split('?');
    const page = query === undefined ? plain(path!) : `${plain(path!)}?${query}`;
    if (!byPage.has(page)) byPage.set(page, url);
  }
  return [...byPage.values()];
}

/** The URL with the analytics opt-out. Text, never URLSearchParams, which re-encodes the query. */
export const withOptOut = (url: string) =>
  `${url}${url.includes('?') ? '&' : '?'}va-disable=1`;

/** How general a route's segment is: static, `[x]`, `[...x]`, `[[...x]]`. */
function generality(segment: string): number {
  if (segment.startsWith('[[...')) return 3;
  if (segment.startsWith('[...')) return 2;
  return segment.startsWith('[') ? 1 : 0;
}

/** Whether a route answers a path, both as segments. */
function fits(route: readonly string[], path: readonly string[]): boolean {
  const rest = route.findIndex((segment) => generality(segment) >= 2);
  if (rest === -1 && route.length !== path.length) return false;
  const fixed = rest === -1 ? route : route.slice(0, rest);
  const required = fixed.length + (rest !== -1 && generality(route[rest]!) === 2 ? 1 : 0);
  return (
    path.length >= required &&
    fixed.every((s, i) => generality(s) === 1 || decoded(s) === decoded(path[i]!))
  );
}

/** Negative when `a` is the more specific of two routes that fit one path. */
function bySpecificity(a: readonly string[], b: readonly string[]): number {
  const longest = Math.max(a.length, b.length);
  for (let i = 0; i < longest; i += 1) {
    const difference = generality(a[i] ?? '') - generality(b[i] ?? '');
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * The route that answers a URL; undefined when none fits. `matched` is what the
 * server says it matched (`x-matched-path`), a path or the route itself.
 */
export function routeOf(
  url: string,
  routes: readonly string[],
  matched?: string,
): string | undefined {
  if (matched !== undefined && routes.includes(matched)) return matched;
  const path = segmentsOf(plain(matched ?? url));
  return routes
    .map((route) => ({ route, segments: segmentsOf(route) }))
    .filter(({ segments }) => fits(segments, path))
    .sort((a, b) => bySpecificity(a.segments, b.segments))[0]?.route;
}

/**
 * Whether a URL that was not measured does not exist on a side. A stated fact,
 * never a guess: the route is not in that side's code; or its sitemap lists other
 * URLs of the route and not this one, and the side answered 404 or was not asked.
 * A side whose code is not known states nothing.
 */
export function isAbsent(
  { url, route, status }: { url: string; route: string; status?: number },
  side: SidePages,
): boolean {
  const { routes, sitemap } = side;
  if (routes === undefined) return false;
  if (!routes.includes(route)) return true;
  if (status !== undefined && status !== 404) return false;
  return (
    !sitemap.some((path) => plain(path) === plain(url)) &&
    sitemap.some((path) => routeOf(path, routes) === route)
  );
}
