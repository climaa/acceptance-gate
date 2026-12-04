/**
 * Where a workspace's page lives. Its own module because the home's sidebar, its
 * search and its gap rows link here, and the page's view model imports them.
 *
 * An address depends on the other workspaces: the folder name alone while it is
 * unique, the whole path once another workspace shares it. A new workspace can
 * therefore move an existing page, `/ui` to `/packages-ui`.
 */
import type { Measurement, Workspace } from './measurement.ts';

/** A hidden directory's dot dropped: `.sandcastle` → `sandcastle`. */
const unhidden = (segment: string) => segment.replace(/^\.+/, '');

/** Where a single-package repository's one workspace, at `.`, is addressed. */
const ROOT_SEGMENT = 'root';

/** The path's last segment, unhidden; `root` for the repository root. */
export function workspaceLeaf(ws: Pick<Workspace, 'path'>): string {
  if (ws.path === '.') return ROOT_SEGMENT;
  return unhidden(ws.path.slice(ws.path.lastIndexOf('/') + 1));
}

/** The whole path as one segment: `packages/variants/buildings` → `packages-variants-buildings`. */
const wholePath = (ws: Pick<Workspace, 'path'>) =>
  ws.path === '.' ? ROOT_SEGMENT : unhidden(ws.path).replaceAll('/', '-');

/**
 * Path → address segment: the leaf unless another workspace shares it, then the whole
 * path. Keyed by path, the one field no two workspaces can share.
 */
function addressesOf(
  workspaces: readonly Pick<Workspace, 'path'>[],
): Map<string, string> {
  const leaves = new Map<string, number>();
  for (const ws of workspaces) {
    const leaf = workspaceLeaf(ws);
    leaves.set(leaf, (leaves.get(leaf) ?? 0) + 1);
  }
  return new Map(
    workspaces.map((ws) => {
      const leaf = workspaceLeaf(ws);
      return [ws.path, leaves.get(leaf) === 1 ? leaf : wholePath(ws)];
    }),
  );
}

const cache = new WeakMap<Measurement, Map<string, string>>();

function addresses(m: Measurement): Map<string, string> {
  let found = cache.get(m);
  if (found === undefined) {
    found = addressesOf(m.workspaces);
    cache.set(m, found);
  }
  return found;
}

/**
 * `part` is `whole` kept to some of its workspaces: its pages stay where the
 * whole measurement puts them, since an address depends on every workspace.
 */
export function adoptAddresses(part: Measurement, whole: Measurement): void {
  cache.set(part, addresses(whole));
}

/** The page's address segment within this measurement. */
export function workspaceSlug(m: Measurement, ws: Pick<Workspace, 'path'>): string {
  const slug = addresses(m).get(ws.path);
  if (slug === undefined) throw new Error(`${ws.path} is not in this measurement`);
  return slug;
}

export const workspaceHref = (m: Measurement, ws: Pick<Workspace, 'path'>) =>
  `/${workspaceSlug(m, ws)}`;

/** Every workspace and pseudo-workspace, one page each. Two sharing an address is a fault. */
export function workspaceParams(m: Measurement): { workspace: string }[] {
  const seen = new Map<string, string>();
  for (const ws of m.workspaces) {
    const slug = workspaceSlug(m, ws);
    const other = seen.get(slug);
    if (other !== undefined)
      throw new Error(`${other} and ${ws.name} would both be at /${slug}`);
    seen.set(slug, ws.name);
  }
  return [...seen.keys()].map((workspace) => ({ workspace }));
}
