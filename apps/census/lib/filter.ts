/**
 * The home's two filters as data. Each is a segment pair of the address, so a
 * filtered page is a page of its own, prerendered already narrowed: its address
 * can be shared and shows nothing else on the way in.
 *
 *     /                              every dimension, every category
 *     /category/apps                 every dimension, apps
 *     /dimension/code                Code, every category
 *     /dimension/code/category/apps  Code, apps
 */
import { notRunScenarios } from './gaps.ts';
import { slowUrls } from './paint.ts';
import {
  CATEGORIES,
  DIMENSIONS,
  type Category,
  type Dimension,
  type Measurement,
} from './measurement.ts';
import { gapPrompt } from './gap-prompt.ts';
import { openUrls } from './layout-shift.ts';
import { workspaceHref } from './workspace-address.ts';
import { gapCard } from './workspace-sections.ts';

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
  /** Its workspace's page; a layout-shift gap's, at the card that draws its figure. */
  workspaceHref: string;
  /** The `/sc:implement` prompt the row's copy button hands out (gap-prompt.ts). */
  prompt: string;
}

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | null =>
  values.find((v) => v === value) ?? null;

/** A dimension's own page. */
export const dimensionHref = (dimension: Dimension) => `/dimension/${dimension}`;

/** A category's own page. */
export const categoryHref = (category: Category) => `/category/${category}`;

/** The dimension a segment names, or `null` for one that names none. */
export const dimensionOf = (segment: string): Dimension | null =>
  oneOf(DIMENSIONS, segment);

/** The category a segment names, or `null` for one that names none. */
export const categoryOf = (segment: string): Category | null =>
  oneOf(CATEGORIES, segment);

/** The four shapes a filter page's address has; each segment is checked after. */
const FILTER_PAGE = /^(?:\/dimension\/([^/]+))?(?:\/category\/([^/]+))?\/?$/;

/**
 * The filter `pathname` names, or `null` when it is no filter page: another
 * page's address, or a segment that names no dimension or no category.
 */
export function filterAt(pathname: string): HomeFilter | null {
  const match = FILTER_PAGE.exec(pathname);
  if (match === null) return null;
  const [, dimension, category] = match;
  const filter = {
    dimension: dimension === undefined ? null : dimensionOf(dimension),
    category: category === undefined ? null : categoryOf(category),
  };
  const named = (segment: string | undefined, value: string | null) =>
    segment === undefined || value !== null;
  return named(dimension, filter.dimension) && named(category, filter.category)
    ? filter
    : null;
}

export const gapAnchor = (id: string) => `gap-${id}`;

/** The link to a gap's row on the page that lists it. */
export const gapHash = (id: string) => `#${encodeURIComponent(gapAnchor(id))}`;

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
      workspaceHref: `${workspaceHref(measurement, ws)}${gapCard(gap.kind)?.hash ?? ''}`,
      prompt: gapPrompt(
        {
          ...gap,
          urls: [...openUrls(ws, gap), ...slowUrls(ws, gap)],
          scenarios: notRunScenarios(ws, gap),
        },
        ws.path,
      ),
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

/** The page of `filter` with `change` applied over it: the home when neither is left. */
export function filterHref(filter: HomeFilter, change: Partial<HomeFilter> = {}): string {
  const next = { ...filter, ...change };
  const dimension = next.dimension === null ? '' : dimensionHref(next.dimension);
  const category = next.category === null ? '' : categoryHref(next.category);
  return `${dimension}${category}` || '/';
}

export interface FilterChip {
  label: string;
  /** The page without this key. */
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
