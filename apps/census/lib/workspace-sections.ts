/**
 * The sections of a workspace's page, named once: the page's headings carry
 * these ids, and the sidebar lists the current workspace's sections as links to
 * them. A section is listed only where the page draws it, read off the page's own
 * view, so the two never disagree.
 */
import type { WorkspaceView } from './workspace.ts';

export type SectionKey =
  | 'overview'
  | 'health'
  | 'files'
  | 'gaps'
  | 'states'
  | 'screens'
  | 'components'
  | 'boards'
  | 'tiles';

/** Each section's heading id and its label, in the page's order. */
export const WORKSPACE_SECTION: Record<SectionKey, { id: string; label: string }> = {
  overview: { id: 'census-overview', label: 'Overview' },
  health: { id: 'census-health-title', label: 'Health' },
  files: { id: 'census-files-title', label: 'Files, largest first' },
  gaps: { id: 'census-gaps-title', label: 'Gaps' },
  states: { id: 'census-states-title', label: 'Screen states' },
  screens: { id: 'census-inventory-title', label: 'Screens' },
  components: { id: 'census-inventory-title', label: 'Components' },
  boards: { id: 'census-boards-title', label: 'Boards' },
  tiles: { id: 'census-tiles-title', label: 'Tiles' },
};

/** The sections `view` draws, in the page's order. */
export function workspaceSections(view: WorkspaceView): SectionKey[] {
  const states = view.states.next !== null || view.states.frameworks.length > 0;
  const inventory: SectionKey =
    view.inventory?.heading === 'Screens' ? 'screens' : 'components';
  const drawn: [SectionKey, boolean][] = [
    ['overview', true],
    ['health', view.health !== null],
    ['files', view.files !== null],
    ['gaps', true],
    ['states', states],
    [inventory, view.inventory !== null],
    ['boards', view.boards !== null],
    ['tiles', view.tileDistances !== null],
  ];
  return drawn.flatMap(([key, shown]) => (shown ? [key] : []));
}

/** A sidebar link per section: its label, and its heading's fragment. */
export const sectionLinks = (keys: readonly SectionKey[]) =>
  keys.map((key) => ({
    label: WORKSPACE_SECTION[key].label,
    href: `#${WORKSPACE_SECTION[key].id}`,
  }));
