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
  ],
};

export const FEATURE_MAP: FeatureMap = {
  apps: APP_WORKSPACES,
  features: FEATURE_APPS,
  localFeatures: [...LOCAL_FEATURES],
  noLoading: NO_LOADING,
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
