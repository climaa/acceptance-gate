import type { SidebarCategory, SidebarWorkspace } from './Sidebar';

type GroupLabel = 'core' | SidebarCategory;

/** The order the tile draws the groups in (CONTEXT.md, _core package_ and _category_). */
const GROUP_ORDER: readonly GroupLabel[] = ['core', 'packages', 'apps', 'scripts'];

export interface WorkspaceGroup {
  label: GroupLabel;
  workspaces: SidebarWorkspace[];
  /** Rows shown and not opened, after the group's own; only `core` has any. */
  locked: readonly string[];
}

/** A core package is listed under `core` alone, and still belongs to its category. */
const labelOf = ({ core, category }: SidebarWorkspace): GroupLabel =>
  core ? 'core' : category;

/**
 * The workspaces under their groups, in group order, each group keeping the
 * caller's order, and `locked` under `core`. A group with no row is left out, so the
 * sidebar never draws a heading over nothing.
 */
export function groupWorkspaces(
  workspaces: readonly SidebarWorkspace[],
  locked: readonly string[] = [],
): WorkspaceGroup[] {
  return GROUP_ORDER.map((label) => ({
    label,
    workspaces: workspaces.filter((workspace) => labelOf(workspace) === label),
    locked: label === 'core' ? locked : [],
  })).filter((group) => group.workspaces.length + group.locked.length > 0);
}
