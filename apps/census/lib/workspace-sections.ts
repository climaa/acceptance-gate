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
  | 'shift'
  | 'screens'
  | 'components'
  | 'boards'
  | 'tiles';

/** Each section's heading id and its sidebar anchor name, in the page's order. */
export const WORKSPACE_SECTION: Record<SectionKey, { id: string; label: string }> = {
  overview: { id: 'census-overview', label: 'overview' },
  health: { id: 'census-health-title', label: 'health' },
  files: { id: 'census-files-title', label: 'files' },
  gaps: { id: 'census-gaps-title', label: 'gaps' },
  states: { id: 'census-states-title', label: 'states' },
  shift: { id: 'census-shift-title', label: 'layout shift' },
  screens: { id: 'census-inventory-title', label: 'screens' },
  components: { id: 'census-inventory-title', label: 'components' },
  boards: { id: 'census-boards-title', label: 'boards' },
  tiles: { id: 'census-tiles-title', label: 'tiles' },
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
    ['shift', view.layoutShift !== null],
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

/**
 * Where on its workspace's page a gap of `kind` has its figure drawn: a layout-shift
 * gap's card. Undefined for a kind whose row says it all.
 */
export const gapCardHash = (kind: string): string | undefined =>
  kind === 'layout-shift' ? `#${WORKSPACE_SECTION.shift.id}` : undefined;
