// The workspaces a run measures, and what each one is.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { categoryOf } from '../../lib/assemble.ts';
import { routerFiles, within } from '../../lib/collect/router-files.ts';
import { leftToParent } from '../../lib/core-packages.ts';
import { frameworkOf } from '../../lib/discover.ts';
import { log, readJson } from './io.mjs';

const CONFIG_NAMES = [
  'vitest.config.mts',
  'vitest.config.ts',
  'vitest.config.mjs',
  'vitest.config.js',
];

/** A discovered Python workspace; every other is JavaScript or TypeScript, as each outside an audit is. */
export const isPython = (ws) => ws.language === 'py';

function workspaces(ctx) {
  // A discovered workspace keeps its framework and router: level 1 reads routes by them.
  if (ctx.discovery) return ctx.discovery.workspaces.map((ws) => ({ ...ws }));
  const packages = ctx
    .tracked('apps/*/package.json', 'packages/*/package.json')
    .map((file) => ({
      name: readJson(join(ctx.root, file)).name,
      path: dirname(file),
    }));
  // A discovered config also measures the workspaces outside apps/ and packages/.
  const listed = new Set(packages.map((ws) => ws.path));
  const discovered = (ctx.discovered?.workspaces ?? [])
    .filter((ws) => !listed.has(ws.path))
    .map(({ name, path, category }) => ({ name, path, category }));
  return [
    ...[...packages, ...ctx.config.pseudoWorkspaces].map((ws) => ({
      ...ws,
      category: categoryOf(ws.path),
    })),
    ...discovered,
  ];
}

/** The workspaces to measure, and the core packages a child leaves to its parent (lib/core-packages.ts). */
export function measurable(ctx) {
  const all = workspaces(ctx);
  const left = ctx.discovery ? [] : leftToParent(ctx.config.repo, all);
  if (left.length > 0)
    log(`left to the parent to measure: ${left.map((ws) => ws.path).join(', ')}`);
  return {
    list: all.filter((ws) => !left.includes(ws)),
    leftOut: left.map(({ name, path }) => ({ name, path })),
  };
}

/**
 * The checkout's Storybook workspace and the names its package.json depends on, as
 * `acceptanceLeftToParent` (lib/core-packages.ts) reads it; null when it has none.
 */
export function storybookManifest(ctx) {
  const path = ctx.config.storybook;
  if (path === null || path === undefined) return null;
  const file = join(ctx.root, within(path, 'package.json'));
  if (!existsSync(file)) return null;
  const pkg = readJson(file);
  return {
    path,
    dependencies: Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }),
  };
}

/** The vitest config a workspace runs under, repo-relative, if any. */
export function configOf(ctx, ws) {
  // The pseudo-workspaces have no config of their own: the shared hermetic one measures them.
  if (ctx.config.pseudoWorkspaces.some((pseudo) => pseudo.path === ws.path))
    return ctx.config.sharedVitestConfig ?? undefined;
  const name = CONFIG_NAMES.find((n) => existsSync(join(ctx.root, ws.path, n)));
  return name ? `${ws.path}/${name}` : undefined;
}

/** A Next App Router workspace's route files, relative to its `app/` (or `src/app/`). */
export function appRouteFiles(ctx, ws) {
  return routerFiles(ctx.tracked(ws.path), ws.path, 'app').files;
}

/** The framework a workspace serves: discovery's word, else its package.json's dependencies. */
export function frameworkOfWorkspace(ctx, ws) {
  if (ws.framework) return ws.framework;
  const file = join(ctx.root, within(ws.path, 'package.json'));
  if (!existsSync(file)) return 'none';
  const pkg = readJson(file);
  return frameworkOf({ ...pkg.dependencies, ...pkg.devDependencies });
}
