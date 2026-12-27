/**
 * The core packages (CONTEXT.md, _core package_): the ones this repository shares
 * with its child projects, each of which keeps a copy at the same path. They are
 * listed here because every console runs this app.
 *
 * A gap in one of them is fixed in this repository, so a child does not measure its
 * copy: the measure step leaves it out (`leftToParent`) and the sidebar draws its row
 * locked (`lockedRows`), beside the apps every child is served from here.
 */
import { categoryOf } from './assemble.ts';
import type { Category, Measurement, Workspace } from './measurement.ts';
import { REPOSITORY } from './repository.ts';

export const CORE_PACKAGES: readonly string[] = [
  'packages/e2e-kit',
  'packages/logger',
  'packages/manual-kit',
  'packages/next-kit',
  'packages/storybook-kit',
  'packages/tsconfig',
  'packages/ui',
  'packages/visual-diff',
];

/** The folders outside `packages/` that are core too: the gate's scripts, the
 *  orchestrator and the pixel perfect skill, copied file for file into each child. */
export const CORE_FOLDERS: readonly string[] = [
  '.claude/skills/pixel-perfect-session',
  '.sandcastle',
  'scripts',
];

/** The apps only this repository keeps, which serve every child's console. */
export const PARENT_APPS: readonly Pick<Workspace, 'name' | 'path'>[] = [
  { name: '@gate/census', path: 'apps/census' },
  { name: '@gate/visual-diff-ui', path: 'apps/visual-diff-ui' },
];

/**
 * A copy a child once added to in place, and the workspace its own part moves to.
 * Until that one exists the copy holds code only the child has, so it is measured.
 */
const EXTENDED_IN: Readonly<Record<string, string>> = {
  'packages/ui': 'packages/ui-extend',
  ...Object.fromEntries(CORE_FOLDERS.map((folder) => [folder, 'tools'])),
};

const ownerOf = (repo: string) => repo.split('/')[0];

/**
 * Whether `ws` is a core package. The path alone does not say so: an audited
 * repository, or another owner's, may have a `packages/ui` of its own.
 */
export const isCore = (
  { repo, audit }: Pick<Measurement, 'repo' | 'audit'>,
  ws: Pick<Workspace, 'path'>,
): boolean =>
  audit === undefined &&
  ownerOf(repo) === ownerOf(REPOSITORY) &&
  CORE_PACKAGES.includes(ws.path);

const isChild = (repo: string) =>
  repo !== REPOSITORY && ownerOf(repo) === ownerOf(REPOSITORY);

/**
 * The workspaces of `repo` it leaves to this repository to measure: its copies of the
 * core packages and folders, but for one that still holds code of its own. None in this
 * repository, nor in another owner's. An audit never asks: it measures all it reads.
 */
export function leftToParent<W extends Pick<Workspace, 'path'>>(
  repo: string,
  workspaces: readonly W[],
): W[] {
  if (!isChild(repo)) return [];
  const paths = new Set(workspaces.map((ws) => ws.path));
  return workspaces.filter(({ path }) => {
    const own = EXTENDED_IN[path];
    const core = CORE_PACKAGES.includes(path) || CORE_FOLDERS.includes(path);
    return core && (own === undefined || paths.has(own));
  });
}

/** A Storybook workspace, and the names its `package.json` depends on. */
export interface StorybookManifest {
  path: string;
  dependencies: readonly string[];
}

const STORYBOOK_KIT = 'packages/storybook-kit';

/**
 * The paths of a child whose acceptance is left to this repository: its Storybook,
 * when built on the kit the run left out. The scenario that a story's address
 * chooses its theme (`storybook.feature`) checks the kit's code, which every child
 * copies file for file, so it is written here once and no child is asked for a copy.
 * The kit is matched by the name the run gave it, never by a scope: each child has
 * its own. None in this repository, nor in another owner's, nor in an audit.
 */
export function acceptanceLeftToParent(
  { repo, audit }: Pick<Measurement, 'repo' | 'audit'>,
  storybook: StorybookManifest | null,
  leftOut: readonly Pick<Workspace, 'name' | 'path'>[],
): string[] {
  if (audit !== undefined || !isChild(repo) || storybook === null) return [];
  const kit = leftOut.find((ws) => ws.path === STORYBOOK_KIT);
  return kit !== undefined && storybook.dependencies.includes(kit.name)
    ? [storybook.path]
    : [];
}

/** One sidebar row a child shows and does not open. */
export interface LockedRow {
  name: string;
  category: Category;
}

/** What a child's sidebar lists locked: the packages it left out, then the parent's apps. */
export function lockedRows({
  repo,
  audit,
  leftOut = [],
}: Pick<Measurement, 'repo' | 'audit' | 'leftOut'>): LockedRow[] {
  if (audit !== undefined || !isChild(repo)) return [];
  return [...leftOut, ...PARENT_APPS].map(({ name, path }) => ({
    name,
    category: categoryOf(path),
  }));
}

/** Whether `ws` is an app of this repository that serves its children's consoles. */
export const servesChildren = (
  { repo, audit }: Pick<Measurement, 'repo' | 'audit'>,
  ws: Pick<Workspace, 'path'>,
): boolean =>
  audit === undefined &&
  repo === REPOSITORY &&
  PARENT_APPS.some((app) => app.path === ws.path);
