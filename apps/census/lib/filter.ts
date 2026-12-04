/**
 * The home's two filters as data. A dimension is a page of its own,
 * `/dimension/<dimension>`, prerendered already narrowed, so its address can be
 * shared and shows nothing of the other dimensions on the way in. A category is
 * `?category=`, applied in the browser to the gap list alone.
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

/** Where the dimension pages live. */
const DIMENSION_ROOT = '/dimension/';

/** A dimension's own page. */
export const dimensionHref = (dimension: Dimension) => `${DIMENSION_ROOT}${dimension}`;

/** The dimension a segment names, or `null` for one that names none. */
export const dimensionOf = (segment: string): Dimension | null =>
  oneOf(DIMENSIONS, segment);

/** The dimension whose page `pathname` is; `null` on every other page. */
export function dimensionAt(pathname: string): Dimension | null {
  if (!pathname.startsWith(DIMENSION_ROOT)) return null;
  return dimensionOf(pathname.slice(DIMENSION_ROOT.length).replace(/\/+$/, ''));
}

/**
 * The filter an address names: the dimension from its path, the category from
 * its query. A value that names nothing is no filter.
 */
export function parseFilter(
  params: { get(name: string): string | null },
  pathname = '/',
): HomeFilter {
  return {
    dimension: dimensionAt(pathname),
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

/**
 * The address with `change` applied over `filter`: the dimension's page, or the
 * home when none is left, with the category as its query.
 */
export function filterHref(filter: HomeFilter, change: Partial<HomeFilter>): string {
  const next = { ...filter, ...change };
  const page = next.dimension === null ? '/' : dimensionHref(next.dimension);
  return next.category === null ? page : `${page}?category=${next.category}`;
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

/** The first {@link GAPS_SHOWN} gaps, and how many the fold hides; `expanded` shows all. */
export function foldGaps<T>(
  rows: readonly T[],
  expanded: boolean,
): { rows: T[]; more: number } {
  const shown = expanded ? [...rows] : rows.slice(0, GAPS_SHOWN);
  return { rows: shown, more: rows.length - shown.length };
}
