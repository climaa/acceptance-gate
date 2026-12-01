/**
 * Where a workspace's page lives. Its own module because the home's sidebar, its
 * search and its gap rows link here, and the page's view model imports them.
 */
import type { Measurement, Workspace } from './measurement.ts';

type Located = Pick<Workspace, 'name' | 'path'>;

/** The path's last segment, a hidden directory's dot dropped: `.sandcastle` → `sandcastle`. */
export function workspaceLeaf(ws: Pick<Workspace, 'path'>): string {
  return ws.path.slice(ws.path.lastIndexOf('/') + 1).replace(/^\.+/, '');
}

/** The whole path as one segment: `packages/variants/buildings` → `packages-variants-buildings`. */
const wholePath = (ws: Located) => ws.path.replace(/^\.+/, '').replaceAll('/', '-');

/** Name → address segment, the leaf unless another workspace shares it; then the whole path. */
function addressesOf(workspaces: readonly Located[]): Map<string, string> {
  const leaves = new Map<string, number>();
  for (const ws of workspaces) {
    const leaf = workspaceLeaf(ws);
    leaves.set(leaf, (leaves.get(leaf) ?? 0) + 1);
  }
  return new Map(
    workspaces.map((ws) => {
      const leaf = workspaceLeaf(ws);
      return [ws.name, leaves.get(leaf) === 1 ? leaf : wholePath(ws)];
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

/** The page's address segment within this measurement. */
export function workspaceSlug(m: Measurement, ws: Pick<Workspace, 'name'>): string {
  const slug = addresses(m).get(ws.name);
  if (slug === undefined) throw new Error(`${ws.name} is not in this measurement`);
  return slug;
}

export const workspaceHref = (m: Measurement, ws: Pick<Workspace, 'name'>) =>
  `/${workspaceSlug(m, ws)}`;

/** Every workspace and pseudo-workspace, one page each. Two sharing an address is a fault. */
export function workspaceParams(m: Measurement): { workspace: string }[] {
  const seen = new Map<string, string>();
  for (const [name, slug] of addresses(m)) {
    const other = seen.get(slug);
    if (other !== undefined)
      throw new Error(`${other} and ${name} would both be at /${slug}`);
    seen.set(slug, name);
  }
  return [...seen.keys()].map((workspace) => ({ workspace }));
}
