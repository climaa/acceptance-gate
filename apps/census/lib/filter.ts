/**
 * The home's two filters, `?dimension=` and `?category=`, as data. The page is
 * prerendered once, unfiltered; the reader's query is applied in the browser by
 * these functions, so a filtered home needs no server and no second build.
 */
import {
  CATEGORIES,
  DIMENSIONS,
  type Category,
  type Dimension,
  type Measurement,
} from './measurement.ts';
import { gapPrompt } from './gap-prompt.ts';
import { workspaceHref } from './workspace-address.ts';

export interface HomeFilter {
  dimension: Dimension | null;
  category: Category | null;
}

export const NO_FILTER: HomeFilter = { dimension: null, category: null };

/** One gap as the gap list draws it. */
export interface GapRow {
  id: string;
  /** The row's element id, which the search palette links to. */
  anchor: string;
  dimension: Dimension;
  category: Category;
  kind: string;
  title: string;
  workspace: string;
  workspaceHref: string;
  /** The `/sc:implement` prompt the row's copy button hands out (gap-prompt.ts). */
  prompt: string;
}

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | null =>
  values.find((v) => v === value) ?? null;

/** The filter a query names; a value that names nothing is no filter. */
export function parseFilter(params: { get(name: string): string | null }): HomeFilter {
  return {
    dimension: oneOf(DIMENSIONS, params.get('dimension')),
    category: oneOf(CATEGORIES, params.get('category')),
  };
}

export const gapAnchor = (id: string) => `gap-${id}`;

/** Every gap, in the file's order, with the category of its workspace. */
export function gapRows(measurement: Measurement): GapRow[] {
  const workspaces = new Map(measurement.workspaces.map((ws) => [ws.name, ws]));
  return measurement.gaps.map((gap) => {
    // `validate.ts` refuses a gap naming no workspace, so the lookup holds.
    const ws = workspaces.get(gap.workspace)!;
    return {
      id: gap.id,
      anchor: gapAnchor(gap.id),
      dimension: gap.dimension,
      category: ws.category,
      kind: gap.kind,
      title: gap.title,
      workspace: gap.workspace,
      workspaceHref: workspaceHref(measurement, ws),
      prompt: gapPrompt(gap, ws.path),
    };
  });
}

/** The gaps the filter keeps. */
export function filterGaps<T extends Pick<GapRow, 'dimension' | 'category'>>(
  rows: readonly T[],
  filter: HomeFilter,
): T[] {
  return rows.filter(
    (row) =>
      (filter.dimension === null || row.dimension === filter.dimension) &&
      (filter.category === null || row.category === filter.category),
  );
}

/** The home's address with `change` applied over `filter`; the bare `/` when nothing is left. */
export function filterHref(filter: HomeFilter, change: Partial<HomeFilter>): string {
  const next = { ...filter, ...change };
  const query = (['dimension', 'category'] as const)
    .filter((key) => next[key] !== null)
    .map((key) => `${key}=${next[key]}`)
    .join('&');
  return query === '' ? '/' : `/?${query}`;
}

export interface FilterChip {
  label: string;
  /** The home without this key. */
  href: string;
}

/** One removable chip per key the filter sets. */
export function filterChips(filter: HomeFilter): FilterChip[] {
  return (['dimension', 'category'] as const).flatMap((key) => {
    const value = filter[key];
    return value === null
      ? []
      : [{ label: `${key}: ${value}`, href: filterHref(filter, { [key]: null }) }];
  });
}

/** The gap list's workspace filter: one choice of the segmented control. */
export interface GapWorkspaceOption {
  value: string;
  label: string;
}

/** The workspace filter's starting choice: every gap. */
export const ALL_WORKSPACES = 'all';

/** The choice that keeps the workspaces no segment names. Not a package name. */
export const OTHER_WORKSPACES = '*other';

/** The workspaces the filter names, by most gaps; past one more, the rest share `other`. */
const NAMED_WORKSPACES = 4;

/** The gap rows the list shows before it folds. */
export const GAPS_SHOWN = 10;

/** A workspace as a segment names it: without its scope, which every one repeats. */
const segmentName = (workspace: string) => workspace.replace(/^@[^/]+\//, '');

/**
 * The workspace filter over these gaps: `All`, then the workspaces with the most
 * gaps, ties by name, and `other` for the rest once more than one would share it.
 * `null` when the gaps sit in one workspace: an empty choice is no choice.
 */
export function gapWorkspaceOptions(
  rows: readonly Pick<GapRow, 'workspace'>[],
): GapWorkspaceOption[] | null {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.workspace, (counts.get(row.workspace) ?? 0) + 1);
  if (counts.size < 2) return null;
  const byName = (a: string, b: string) => {
    const [x, y] = [segmentName(a), segmentName(b)];
    return x < y ? -1 : x > y ? 1 : 0;
  };
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || byName(a[0], b[0]));
  const named =
    ranked.length > NAMED_WORKSPACES + 1 ? ranked.slice(0, NAMED_WORKSPACES) : ranked;
  const rest = ranked.slice(named.length).reduce((sum, [, n]) => sum + n, 0);
  return [
    { value: ALL_WORKSPACES, label: 'All' },
    ...named.map(([workspace, n]) => ({
      value: workspace,
      label: `${segmentName(workspace)} ${n}`,
    })),
    ...(rest > 0 ? [{ value: OTHER_WORKSPACES, label: `other ${rest}` }] : []),
  ];
}

/** The gaps one choice of the workspace filter keeps. */
export function pickGaps<T extends Pick<GapRow, 'workspace'>>(
  rows: readonly T[],
  choice: string,
  options: readonly GapWorkspaceOption[] | null,
): T[] {
  if (options === null || choice === ALL_WORKSPACES) return [...rows];
  if (choice !== OTHER_WORKSPACES) return rows.filter((row) => row.workspace === choice);
  const named = new Set(options.map((option) => option.value));
  return rows.filter((row) => !named.has(row.workspace));
}

/**
 * The segment a workspace choice lands on: itself when a segment names it, `other`
 * when the workspace is among the gaps `other` keeps, and `All` for one these gaps
 * do not hold — such as a workspace the address names that a dimension filter emptied.
 */
export function gapWorkspaceChoice(
  workspace: string,
  rows: readonly Pick<GapRow, 'workspace'>[],
  options: readonly GapWorkspaceOption[] | null,
): string {
  if (options === null) return ALL_WORKSPACES;
  if (options.some((option) => option.value === workspace)) return workspace;
  const other = options.some((option) => option.value === OTHER_WORKSPACES);
  return other && rows.some((row) => row.workspace === workspace)
    ? OTHER_WORKSPACES
    : ALL_WORKSPACES;
}

/** The home's gap list narrowed to one workspace: where a Stories row's count leads. */
export const gapsOfWorkspace = (workspace: string) =>
  `/?workspace=${encodeURIComponent(workspace)}#census-gaps-title`;

/** The first {@link GAPS_SHOWN} gaps, and how many the fold hides; `expanded` shows all. */
export function foldGaps<T>(
  rows: readonly T[],
  expanded: boolean,
): { rows: T[]; more: number } {
  const shown = expanded ? [...rows] : rows.slice(0, GAPS_SHOWN);
  return { rows: shown, more: rows.length - shown.length };
}
