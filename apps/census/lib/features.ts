/**
 * Which deployed app each acceptance feature visits.
 *
 * Kept by hand on purpose. The suite has no per-app project and its step files
 * reach the console by absolute URL and the blog by a relative one, so nothing in
 * a `.feature` says which app it drives. A tag would say it, but a `.feature`
 * file is a product requirement and only its owner edits one. So the map lives
 * here, and a feature it does not name fails the measure step rather than going
 * uncounted: the census test suite reads `apps/e2e/features/` and refuses an
 * unmapped name, and the validator refuses a measurement that lists one.
 *
 * Keys are file names without `.feature`, unique across `acceptance/` and
 * `local/` (the suite test checks it).
 */

/** Every deployed app, and the workspace it is built from. */
export const APP_WORKSPACES = {
  blog: 'apps/blog',
  console: 'apps/visual-diff-ui',
  manual: 'apps/manual',
  storybook: 'apps/storybook',
  census: 'apps/census',
} as const;

export type App = keyof typeof APP_WORKSPACES;

export const FEATURE_APPS: Readonly<Record<string, App>> = {
  a11y: 'blog',
  about: 'blog',
  blog: 'blog',
  'changelog-comments': 'blog',
  'link-preview': 'blog',
  smoke: 'blog',
  'visual-diff-a11y': 'console',
  'visual-diff-console': 'console',
  'visual-diff-design': 'console',
  'visual-diff-report': 'console',
  'visual-diff-sample': 'console',
  'visual-diff-share': 'console',
  'visual-diff-shot': 'console',
  'visual-diff-tokens': 'console',
  census: 'census',
  manual: 'manual',
  storybook: 'storybook',
  // `features/local/`: run on a machine with a data directory, never in the gate.
  // Counted apart from the acceptance suite, so never what makes an app visited.
  'blog-content': 'blog',
  'visual-diff-flow': 'console',
};

/** The features under `features/local/`, which never count towards a visit. */
export const LOCAL_FEATURES: ReadonlySet<string> = new Set([
  'blog-content',
  'visual-diff-flow',
]);

/**
 * What one repository says about its deployed apps and its features. This
 * repository's is the three constants above; another checkout's comes from its
 * `census.config.json` (`config.ts`), which is why everything below takes one.
 */
export interface FeatureMap {
  /** Deployed app → the workspace it is built from. */
  readonly apps: Readonly<Record<string, string>>;
  /** Feature name → the app it visits. */
  readonly features: Readonly<Record<string, string>>;
  /** The features that run on a machine with a data directory, never in the suite. */
  readonly localFeatures: readonly string[];
  /**
   * Deployed-app workspace path → the routes (as `routeStates` writes them,
   * `/blog/[slug]`) that deliberately have no loading state, because they must
   * render without JavaScript: a `loading.tsx` wraps the page in a Suspense
   * boundary whose large content React streams hidden. Such a route is never a
   * loading gap; it still counts as `none` in the Screen states pies.
   */
  readonly noLoading?: Readonly<Record<string, readonly string[]>>;
  /**
   * Workspace path → the exported components that deliberately have no story,
   * because they draw no pixels a capture can hold: a story of one would
   * photograph an empty frame, or pixels that depend on the capturing machine's
   * GPU, and its tile would draw neither. Such a component is never a
   * story-missing gap; it still counts as unstoried in the Visual figures.
   */
  readonly noStory?: Readonly<Record<string, readonly string[]>>;
  /**
   * Deployed-app workspace path → route → why it deliberately has no metadata of
   * its own. Such a route is never a metadata gap; it still counts as inherited or
   * none in the Metadata pie.
   */
  readonly noMetadata?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * Deployed-app workspace path → route → why no acceptance scenario needs to open
   * it. Such a route is never a route-unvisited gap; the measurement still lists it
   * among the unvisited.
   */
  readonly noScenario?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** Whether `map` declares `route` of the app built from `workspace` exempt from a loading state. */
export function exemptFromLoading(
  map: Pick<FeatureMap, 'noLoading'>,
  workspace: string,
  route: string,
): boolean {
  const routes =
    map.noLoading !== undefined && Object.hasOwn(map.noLoading, workspace)
      ? map.noLoading[workspace]
      : undefined;
  return routes?.includes(route) ?? false;
}

/** Whether `reasons` says why, for `route` of the app built from `workspace`. */
const hasReason = (
  reasons: FeatureMap['noMetadata'] = {},
  workspace: string,
  route: string,
): boolean =>
  Object.hasOwn(reasons, workspace) && Object.hasOwn(reasons[workspace]!, route);

/** Whether `map` says why `route` of the app built from `workspace` has no metadata of its own. */
export const exemptFromMetadata = (
  map: Pick<FeatureMap, 'noMetadata'>,
  workspace: string,
  route: string,
): boolean => hasReason(map.noMetadata, workspace, route);

/** Whether `map` says why no scenario opens `route` of the app built from `workspace`. */
export const exemptFromScenario = (
  map: Pick<FeatureMap, 'noScenario'>,
  workspace: string,
  route: string,
): boolean => hasReason(map.noScenario, workspace, route);

/** Whether `map` declares `component` of `workspace` exempt from a story. */
export function exemptFromStory(
  map: Pick<FeatureMap, 'noStory'>,
  workspace: string,
  component: string,
): boolean {
  const components =
    map.noStory !== undefined && Object.hasOwn(map.noStory, workspace)
      ? map.noStory[workspace]
      : undefined;
  return components?.includes(component) ?? false;
}

/**
 * This repository's routes that render without JavaScript, so have no loading
 * state: the blog's reading pages (#997) and every census page (#1016). Each
 * app pins the same list against its file tree (`__tests__/route-loading.test.ts`).
 *
 * One list, because two readers must agree on it: `census:measure` files the
 * gaps under `DEFAULT_CONFIG`, which copies it, and the app derives them again
 * under `FEATURE_MAP` to check the committed measurement. Two lists that
 * differed left every measurement of main failing that check (#1026).
 */
export const NO_LOADING: NonNullable<FeatureMap['noLoading']> = {
  'apps/blog': ['/blog', '/blog/[slug]', '/blog/page/[n]', '/changelog'],
  'apps/census': [
    '/',
    '/[workspace]',
    '/category/[category]',
    '/dimension/[dimension]',
    '/dimension/[dimension]/category/[category]',
    '/dimension/health/dead-code',
    '/dimension/health/dead-code/[kind]',
    '/dimension/health/styling',
    '/dimension/health/styling/[kind]',
  ],
};

/**
 * This repository's components that draw no pixels a capture can hold:
 *
 * - next-kit's `SiteAnalytics`, which only mounts Vercel's page-view beacon. A
 *   story of it would load that third-party script inside a capture to
 *   photograph an empty frame.
 * - census's `Scene`, the WebGL pyramid laid over the flat `TestPyramid`. Its
 *   pixels are the capturing machine's GPU's, so Storybook swaps it for the flat
 *   figure (`apps/storybook/.storybook/census-pyramid.tsx`), whose pixels the
 *   home's screen stories already capture.
 * - visual-diff-ui's `ReportContents`, `ComparisonContents` and `ShotContents`,
 *   the async server components that read a report, a comparison or a shot off
 *   the data directory and hand it to `ReportTemplate`, `ComparisonRoute` or
 *   `ShotView`. Their reads open files and request headers, which Storybook's
 *   browser cannot, and every pixel they draw is the component they hand to,
 *   which the Report, Comparison and Shot screen stories already capture.
 * - storybook-kit's `ThemedDocsContainer`, addon-docs's own container handed the
 *   toolbar's theme. Every pixel is addon-docs's, and it takes the context of a
 *   docs page, which a story is not.
 *
 * One list,
 * read by `census:measure` through `DEFAULT_CONFIG` and by the app, as
 * `NO_LOADING` is.
 */
export const NO_STORY: NonNullable<FeatureMap['noStory']> = {
  'apps/census': ['Scene'],
  'apps/visual-diff-ui': ['ReportContents', 'ComparisonContents', 'ShotContents'],
  'packages/next-kit': ['SiteAnalytics'],
  'packages/storybook-kit': ['ThemedDocsContainer'],
};

export const FEATURE_MAP: FeatureMap = {
  apps: APP_WORKSPACES,
  features: FEATURE_APPS,
  localFeatures: [...LOCAL_FEATURES],
  noLoading: NO_LOADING,
  noStory: NO_STORY,
};

/** `acceptance/visual-diff-shot.feature` → `visual-diff-shot`. */
export function featureName(file: string): string {
  const base = String(file.split('/').at(-1));
  return base.endsWith('.feature') ? base.slice(0, -'.feature'.length) : base;
}

/** The names the map does not know, in the order given. */
export function unmappedFeatures(
  names: readonly string[],
  map: FeatureMap = FEATURE_MAP,
): string[] {
  return names.filter((name) => !Object.hasOwn(map.features, name));
}

/** The workspace path a feature's app is built from, or `undefined` if unmapped. */
export function featureWorkspace(
  name: string,
  map: FeatureMap = FEATURE_MAP,
): string | undefined {
  const app = Object.hasOwn(map.features, name) ? map.features[name] : undefined;
  return app !== undefined && Object.hasOwn(map.apps, app) ? map.apps[app] : undefined;
}
