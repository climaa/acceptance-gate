/**
 * The sections of a workspace's page, named once: the page's headings carry
 * these ids, and the sidebar lists the current workspace's sections as links to
 * them. A section is listed only where the page draws it, read off the page's own
 * view, so the two never disagree.
 */
import type { GapKind } from './measurement.ts';
import type { WorkspaceView } from './workspace.ts';

export type SectionKey =
  | 'overview'
  | 'health'
  | 'files'
  | 'gaps'
  | 'states'
  | 'metadata'
  | 'shift'
  | 'vitals'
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
  metadata: { id: 'census-metadata-title', label: 'metadata' },
  shift: { id: 'census-shift-title', label: 'layout shift' },
  /** The same card once it draws the largest paints too. */
  vitals: { id: 'census-shift-title', label: 'web vitals' },
  screens: { id: 'census-inventory-title', label: 'screens' },
  components: { id: 'census-inventory-title', label: 'components' },
  boards: { id: 'census-boards-title', label: 'boards' },
  tiles: { id: 'census-tiles-title', label: 'tiles' },
};

/** Whether the page's Layout shift card draws the largest paints, and so is Web vitals. */
export const isVitals = ({ layoutShift }: Pick<WorkspaceView, 'layoutShift'>) =>
  layoutShift?.readings?.state === 'measured' &&
  layoutShift.readings.paintBands !== undefined;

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
    ['metadata', view.pageMetadata !== null],
    [isVitals(view) ? 'vitals' : 'shift', view.layoutShift !== null],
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

/** The card of its workspace's page that draws a gap's figure, for the kinds with one. */
const GAP_CARD: Partial<Record<GapKind, { section: SectionKey; title: string }>> = {
  'layout-shift': { section: 'shift', title: 'Layout shift' },
  'slow-paint': { section: 'shift', title: 'Layout shift' },
  'metadata-missing': { section: 'metadata', title: 'Metadata' },
  'metadata-base-missing': { section: 'metadata', title: 'Metadata' },
};

/** That card's fragment and title. Undefined for a kind whose row says it all. */
export function gapCard(kind: GapKind): { hash: string; title: string } | undefined {
  const card = GAP_CARD[kind];
  return card && { hash: `#${WORKSPACE_SECTION[card.section].id}`, title: card.title };
}
