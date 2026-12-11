/**
 * What `pnpm census:measure` has to be told about a repository before it can
 * measure it: which workspace builds Storybook, which paths hold code no package
 * owns, which apps are deployed and which app each acceptance feature visits.
 *
 * This repository's answers are constants in `features.ts` and `assemble.ts`,
 * gathered here as `DEFAULT_CONFIG`. Another checkout states its own in a
 * `census.config.json` at its root, and `census:measure --root <checkout>` reads
 * that file instead: the same measuring code, a different repository.
 *
 * A repository census does not own carries no such file. Its config is built
 * from the discovery `census:discover` wrote about it (`configFromDiscovery`),
 * which `census:measure --config <discovery.json>` reads in audit mode.
 *
 * A checkout with no `census.config.json`, or one that leaves fields out, has
 * the rest discovered from its tracked files (`lib/detect.ts`): the file is then
 * a set of overrides, each stated field replacing the discovered one whole.
 *
 * Nothing here reads a disk. The measure step reads the file and tells
 * `configProblems` what the checkout holds; an invalid file stops the run before
 * a single suite starts, with every problem named.
 */
import { z } from 'zod';

import { PSEUDO_WORKSPACES } from './assemble.ts';
import { discoverySchema, type Discovery } from './discover.ts';
import { FEATURE_MAP, NO_LOADING, NO_STORY, type FeatureMap } from './features.ts';

/** The file a measured checkout keeps at its root. */
export const CHECKOUT_CONFIG = 'census.config.json';

const text = z.string().min(1);

const configSchema = z.strictObject({
  /** `owner/name` on GitHub, as the measurement names it. */
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'expected owner/name'),
  /** The workspace whose build writes `storybook-static/index.json`, or `null` if there is none. */
  storybook: text.nullable(),
  /** The vitest config the pseudo-workspaces run under, or `null` if there is none. */
  sharedVitestConfig: text.nullable(),
  /** Code measured by path rather than as a package: `{ name: 'scripts/', path: 'scripts' }`. */
  pseudoWorkspaces: z.array(z.strictObject({ name: text, path: text })),
  /** Deployed app → the workspace it is built from. */
  apps: z.record(text, text),
  /** Feature name (the file's, without `.feature`) → the app it visits. */
  features: z.record(text, text),
  /** The features under `features/local/`, which never make an app visited. */
  localFeatures: z.array(text),
  /**
   * Deployed-app workspace path → the routes that deliberately have no loading
   * state, because they must render without JavaScript (`FeatureMap.noLoading`).
   */
  noLoading: z.record(text, z.array(text)).optional(),
  /**
   * Workspace path → the components that deliberately have no story, because
   * they draw no pixels a capture can hold (`FeatureMap.noStory`).
   */
  noStory: z.record(text, z.array(text)).optional(),
});

export type CensusConfig = z.infer<typeof configSchema> & FeatureMap;

export const DEFAULT_CONFIG: CensusConfig = {
  repo: 'climaa/acceptance-gate',
  storybook: FEATURE_MAP.apps.storybook ?? 'apps/storybook',
  sharedVitestConfig: 'vitest.sandcastle.config.mts',
  pseudoWorkspaces: PSEUDO_WORKSPACES.map((ws) => ({ ...ws })),
  apps: { ...FEATURE_MAP.apps },
  features: { ...FEATURE_MAP.features },
  localFeatures: [...FEATURE_MAP.localFeatures],
  noLoading: Object.fromEntries(
    Object.entries(NO_LOADING).map(([path, routes]) => [path, [...routes]]),
  ),
  noStory: Object.fromEntries(
    Object.entries(NO_STORY).map(([path, components]) => [path, [...components]]),
  ),
};

/** What the measure step found in the checkout, for the rules a shape cannot check. */
export interface Checkout {
  /** Whether a repo-relative file or directory exists. */
  has(path: string): boolean;
  /** The name of every `.feature` under `apps/e2e/features/`, without the extension. */
  featureNames: readonly string[];
  /** The route URLs of the App Router app at a workspace path, as `routeStates` writes them. */
  routes(workspace: string): readonly string[];
}

function pathProblems(config: CensusConfig, checkout: Checkout): string[] {
  const workspace = (where: string, path: string) =>
    checkout.has(`${path}/package.json`) ? [] : [`${where}: ${path} is not a workspace`];
  return [
    ...(config.storybook === null ? [] : workspace('storybook', config.storybook)),
    ...Object.entries(config.apps).flatMap(([app, path]) =>
      workspace(`apps.${app}`, path),
    ),
    ...config.pseudoWorkspaces.flatMap((ws, index) =>
      checkout.has(ws.path)
        ? []
        : [`pseudoWorkspaces.${index}.path: ${ws.path} does not exist`],
    ),
    ...(config.sharedVitestConfig === null || checkout.has(config.sharedVitestConfig)
      ? []
      : [`sharedVitestConfig: ${config.sharedVitestConfig} does not exist`]),
  ];
}

function featureProblems(
  config: CensusConfig,
  checkout: Checkout,
  everyFeature: boolean,
): string[] {
  const written = new Set(checkout.featureNames);
  return [
    ...Object.entries(config.features).flatMap(([feature, app]) => [
      ...(Object.hasOwn(config.apps, app)
        ? []
        : [`features.${feature}: ${app} is not in apps`]),
      ...(written.has(feature)
        ? []
        : [`features.${feature}: no ${feature}.feature under apps/e2e/features`]),
    ]),
    ...checkout.featureNames
      .filter((name) => everyFeature && !Object.hasOwn(config.features, name))
      .map((name) => `features: ${name}.feature is not mapped to an app`),
    ...config.localFeatures.flatMap((name, index) =>
      Object.hasOwn(config.features, name)
        ? []
        : [`localFeatures.${index}: ${name} is not in features`],
    ),
  ];
}

/** A `noLoading` key that is no deployed app, or a route its app does not have. */
function noLoadingProblems(config: CensusConfig, checkout: Checkout): string[] {
  const deployed = new Set(Object.values(config.apps));
  return Object.entries(config.noLoading ?? {}).flatMap(([path, routes]) => {
    if (!deployed.has(path)) return [`noLoading.${path}: ${path} is not in apps`];
    const known = new Set(checkout.routes(path));
    return routes.flatMap((route, index) =>
      known.has(route)
        ? []
        : [`noLoading.${path}.${index}: ${route} is not a route of ${path}`],
    );
  });
}

/** A `noStory` key that is no workspace of the checkout. */
function noStoryProblems(config: CensusConfig, checkout: Checkout): string[] {
  return Object.keys(config.noStory ?? {}).flatMap((path) =>
    checkout.has(`${path}/package.json`)
      ? []
      : [`noStory.${path}: ${path} is not a workspace`],
  );
}

/**
 * A checkout's parsed `census.config.json`, or every problem with it as
 * `<path>: <what is wrong>`. Shape first; only a file of the right shape goes on
 * to the rules that compare it with the checkout.
 */
export function readConfig(
  value: unknown,
  checkout: Checkout,
): { config: CensusConfig } | { problems: string[] } {
  const parsed = parseConfig(value);
  if ('problems' in parsed) return parsed;
  const problems = configProblems(parsed.config, checkout);
  return problems.length > 0 ? { problems } : parsed;
}

/**
 * Every rule that compares a config with the checkout it describes. A config
 * whose features were attributed by discovery (`lib/detect.ts`) passes
 * `everyFeature: false`: a feature no rule could attribute is named apart, not a
 * problem.
 */
export function configProblems(
  config: CensusConfig,
  checkout: Checkout,
  { everyFeature = true }: { everyFeature?: boolean } = {},
): string[] {
  return [
    ...pathProblems(config, checkout),
    ...featureProblems(config, checkout, everyFeature),
    ...noLoadingProblems(config, checkout),
    ...noStoryProblems(config, checkout),
  ];
}

/** Whether a parsed `census.config.json` states every field, as every one written before discovery does. */
export function statesEveryField(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return true;
  return Object.entries(configSchema.shape)
    .filter(([, field]) => !field.safeParse(undefined).success)
    .every(([key]) => Object.hasOwn(value, key));
}

/**
 * The fields a `census.config.json` that leaves some out states, each checked as
 * the whole file's would be, or every problem with them. What it leaves out is
 * discovered (`lib/detect.ts`).
 */
export function parseOverrides(
  value: unknown,
): { overrides: Partial<CensusConfig> } | { problems: string[] } {
  const parsed = configSchema.partial().safeParse(value);
  if (parsed.success) return { overrides: parsed.data };
  return {
    problems: parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || CHECKOUT_CONFIG}: ${issue.message}`,
    ),
  };
}

/**
 * The shape check alone, for a reader with no checkout to compare against: the
 * app, reading the copy `census:measure --root` leaves beside a measurement.
 */
export function parseConfig(
  value: unknown,
): { config: CensusConfig } | { problems: string[] } {
  const parsed = configSchema.safeParse(value);
  if (parsed.success) return { config: parsed.data };
  return {
    problems: parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || CHECKOUT_CONFIG}: ${issue.message}`,
    ),
  };
}

/** A discovery that names the repository it read, as a measurement has to. */
export type NamedDiscovery = Discovery & { repo: string };

/**
 * A `discovery.json` as `census:measure --config` reads it, or every problem
 * with it as `<path>: <what is wrong>`: its schema first, then the one field a
 * measurement cannot do without.
 */
export function readDiscovery(
  value: unknown,
): { discovery: NamedDiscovery } | { problems: string[] } {
  const parsed = discoverySchema.safeParse(value);
  if (!parsed.success)
    return {
      problems: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'discovery.json'}: ${issue.message}`,
      ),
    };
  const { repo } = parsed.data;
  if (repo === null)
    return {
      problems: [
        'repo: the discovery names no owner/name, and a measurement has to (origin is not on GitHub)',
      ],
    };
  return { discovery: { ...parsed.data, repo } };
}

/**
 * What a repository census does not own would say about itself, from its
 * discovery: every workspace with a framework is a deployed app, and nothing is
 * known of features, pseudo-workspaces or a shared vitest config.
 */
export function configFromDiscovery(discovery: NamedDiscovery): CensusConfig {
  return {
    repo: discovery.repo,
    storybook: discovery.storybook?.workspace ?? null,
    sharedVitestConfig: null,
    pseudoWorkspaces: [],
    apps: Object.fromEntries(
      discovery.workspaces
        .filter((ws) => ws.framework !== 'none')
        .map((ws) => [ws.name, ws.path]),
    ),
    features: {},
    localFeatures: [],
  };
}
