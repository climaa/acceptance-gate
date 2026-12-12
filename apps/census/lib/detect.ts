/**
 * A checkout's census config, worked out from its discovery instead of written
 * by hand, so `census:measure --root` can measure a repository that carries no
 * `census.config.json`, or only part of one (CONTEXT.md, _override_).
 *
 * The rules, each answering from tracked files alone:
 *
 * - **apps**: every discovered workspace with a framework, plus the Storybook
 *   workspace, keyed by the last segment of its path (`apps/web` → `web`). A key
 *   two workspaces would share falls back to each one's package name.
 * - **features**: each `.feature` file goes to the app whose workspace holds it,
 *   else the app a folder of its path is named after
 *   (`features/acceptance/web/home.feature`), else the app its own name is or
 *   starts with (`web.feature`, `web-search.feature`, the longest key winning),
 *   else the one app when there is one. A feature no rule settles visits no app:
 *   it still counts in the suite, and is named so the person can override it.
 * - **localFeatures**: the features under a `local/` folder.
 * - **storybook**: discovery's. **pseudoWorkspaces**: none. **sharedVitestConfig**:
 *   none.
 *
 * A `census.config.json` that states a field replaces the discovered one whole,
 * never key by key: a file written before discovery existed, with every field,
 * reads exactly as it always did.
 *
 * Every function here is pure; `scripts/measure.mjs` hands it the discovery and
 * the tracked `.feature` paths.
 */
import { posix } from 'node:path';

import { CHECKOUT_CONFIG, type CensusConfig } from './config.ts';
import type { Discovery } from './discover.ts';
import { featureName } from './features.ts';

/** What the rules settled, and the features none of them could attribute. */
export interface Detected {
  config: CensusConfig;
  /** Feature names no rule settled: counted in the suite, credited to no app. */
  unattributed: string[];
}

/** `apps/web` → `web`; `.` → the package name without its scope. */
function shortName(path: string, name: string): string {
  return path === '.' ? (name.split('/').at(-1) ?? name) : posix.basename(path);
}

/** Every deployed app the discovery shows, keyed as a person would write it. */
export function detectedApps(discovery: Discovery): Record<string, string> {
  const storybook = discovery.storybook?.workspace;
  const deployed = discovery.workspaces.filter(
    (ws) => ws.framework !== 'none' || ws.path === storybook,
  );
  const counts = new Map<string, number>();
  for (const ws of deployed) {
    const key = shortName(ws.path, ws.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries(
    deployed
      .map((ws) => {
        const key = shortName(ws.path, ws.name);
        return [counts.get(key) === 1 ? key : ws.name, ws.path] as const;
      })
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

const inside = (file: string, dir: string) => dir === '.' || file.startsWith(`${dir}/`);

/** The app whose workspace holds the file: the deepest one, so `apps/web` beats `.`. */
function byWorkspace(file: string, apps: Record<string, string>): string | undefined {
  return Object.entries(apps)
    .filter(([, path]) => path !== '.' && inside(file, path))
    .sort(([, a], [, b]) => b.length - a.length)[0]?.[0];
}

/** The app a folder of the file's path is named after, the nearest folder first. */
function byFolder(file: string, apps: Record<string, string>): string | undefined {
  const folders = file.split('/').slice(0, -1).reverse();
  return folders.find((folder) => Object.hasOwn(apps, folder));
}

/** The app the feature's name is, or starts with followed by `-`; the longest key wins. */
function byName(name: string, apps: Record<string, string>): string | undefined {
  return Object.keys(apps)
    .filter((app) => name === app || name.startsWith(`${app}-`))
    .sort((a, b) => b.length - a.length)[0];
}

/** The app a tracked `.feature` file visits by the rules above, or `undefined`. */
export function featureApp(
  file: string,
  apps: Record<string, string>,
): string | undefined {
  const keys = Object.keys(apps);
  return (
    byWorkspace(file, apps) ??
    byFolder(file, apps) ??
    byName(featureName(file), apps) ??
    (keys.length === 1 ? keys[0] : undefined)
  );
}

/** Whether a feature file sits under a `local/` folder: run by hand, never in the suite. */
export const isLocalFeature = (file: string) =>
  file.split('/').slice(0, -1).includes('local');

/**
 * The census config a checkout's discovery, its `.feature` files and the fields
 * its `census.config.json` states add up to, or why there is none. A stated
 * field replaces the discovered one whole; features are attributed to the apps
 * the result has, stated or discovered, so a file that states only `apps` still
 * has its features settled against them.
 */
export function detectConfig(
  discovery: Discovery,
  featureFiles: readonly string[],
  overrides: Partial<CensusConfig> = {},
): Detected | { problems: string[] } {
  const repo = overrides.repo ?? discovery.repo;
  if (repo === null)
    return {
      problems: [
        `repo: origin is not on GitHub, so nothing names the repository; state "repo": "owner/name" in ${CHECKOUT_CONFIG}`,
      ],
    };
  const apps = overrides.apps ?? detectedApps(discovery);
  const files = [...featureFiles].sort();
  const unattributed: string[] = [];
  const features: Record<string, string> = {};
  for (const file of files) {
    const app = featureApp(file, apps);
    if (app === undefined) unattributed.push(featureName(file));
    else features[featureName(file)] = app;
  }
  const stated = overrides.features ?? features;
  return {
    config: {
      storybook: discovery.storybook?.workspace ?? null,
      sharedVitestConfig: null,
      pseudoWorkspaces: [],
      features: stated,
      localFeatures: files
        .filter(isLocalFeature)
        .map(featureName)
        .filter((name) => Object.hasOwn(stated, name)),
      ...withoutUndefined(overrides),
      repo,
      apps,
    },
    unattributed: overrides.features === undefined ? unattributed : [],
  };
}

function withoutUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Partial<T>;
}
