/**
 * The core packages (CONTEXT.md, _core package_): the ones this repository shares
 * with its child projects, each of which keeps a copy at the same path. They are
 * listed here because every console runs this app.
 */
import type { Measurement, Workspace } from './measurement.ts';
import { REPOSITORY } from './repository.ts';

export const CORE_PACKAGES: readonly string[] = [
  'packages/logger',
  'packages/tsconfig',
  'packages/ui',
  'packages/visual-diff',
];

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
