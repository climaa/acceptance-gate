/**
 * What the frame around every page draws at an address: the breadcrumb, which
 * sidebar row is current, and which band sits under the top bar. Pure, so the
 * shell only reads it: the home and each filter page light a dimension and
 * offer the filters, with a category's own counts on a category's page; a
 * workspace page lights its workspace and only dates the measurement; a dead
 * code page, the repository's alone, lights Health and does the same; an address
 * no page answers lights nothing and offers no filter.
 */
import {
  DEAD_CODE_HREF,
  DEAD_CODE_TITLE,
  DEAD_KIND_NAME,
  type DeadKind,
  deadPageAt,
} from './dead-code-pages.ts';
import {
  categoryHref,
  dimensionHref,
  filterAt,
  filterHref,
  type HomeFilter,
} from './filter.ts';
import type { BandFilters, ShellDimension, ShellView, ShellWorkspace } from './home.ts';
import { DIMENSION_LABEL } from './trend.ts';
import { sectionLinks } from './workspace-sections.ts';

export interface Crumb {
  label: string;
  href?: string;
}

/** A sidebar row as the frame draws it: lit or not, with the lit page's sections. */
export type FrameWorkspace = Omit<ShellWorkspace, 'sections'> & {
  current: boolean;
  /** The current row's page sections, as links; none on every other row. */
  sections: { label: string; href: string }[];
};

export interface FrameView {
  breadcrumb: Crumb[];
  dimensions: ShellDimension[];
  workspaces: FrameWorkspace[];
  /** `filters` on the home and each filter page; `meta` where there is nothing to filter. */
  band: 'filters' | 'meta';
  /** The band's strips, counted over what the page shows; `null` with nothing measured. */
  filters: BandFilters | null;
}

/** The last crumb at an address that is no page of the census. */
export const MISS_LABEL = 'Not found';

/** A row unlit, or lit with its page's sections. */
const rowOf = (ws: ShellWorkspace, current: boolean): FrameWorkspace => ({
  ...ws,
  current,
  sections: current ? sectionLinks(ws.sections) : [],
});

const trimmed = (pathname: string) =>
  pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

/** The page's own crumbs: its dimension, or the overview, then its category. */
function filterCrumbs({ dimension, category }: HomeFilter): Crumb[] {
  const label = dimension === null ? 'Overview' : DIMENSION_LABEL[dimension];
  return category === null
    ? [{ label }]
    : [{ label, href: filterHref({ dimension, category: null }) }, { label: category }];
}

/** A dead code page's crumbs, under Health. */
function deadCrumbs(kind: DeadKind | null): Crumb[] {
  const health = { label: DIMENSION_LABEL.health, href: dimensionHref('health') };
  return kind === null
    ? [health, { label: DEAD_CODE_TITLE }]
    : [
        health,
        { label: DEAD_CODE_TITLE, href: DEAD_CODE_HREF },
        { label: DEAD_KIND_NAME[kind].crumb },
      ];
}

/** What the frame draws of the repository, or of the filter's category on its pages. */
function partOf(view: ShellView, { category }: HomeFilter) {
  if (view.state === 'empty') return { ...view, filters: null };
  return category === null ? view : view.byCategory[category];
}

export function frameAt(
  view: ShellView,
  filter: HomeFilter,
  pathname: string,
): FrameView {
  const root: Crumb[] = [
    { label: view.repoName, href: view.githubHref },
    { label: 'census', href: '/' },
  ];
  const unlit = {
    dimensions: view.dimensions.map((d) => ({ ...d, current: false })),
    band: 'meta' as const,
    filters: null,
  };
  const at = trimmed(pathname);
  const here = view.workspaces.find((ws) => ws.href === at);
  if (here !== undefined) {
    return {
      ...unlit,
      breadcrumb: [
        ...root,
        { label: here.category, href: categoryHref(here.category) },
        { label: here.name },
      ],
      workspaces: view.workspaces.map((ws) => rowOf(ws, ws === here)),
    };
  }
  const dead = deadPageAt(at);
  if (dead !== null) {
    return {
      ...unlit,
      breadcrumb: [...root, ...deadCrumbs(dead.kind)],
      dimensions: view.dimensions.map((d) => ({ ...d, current: d.id === 'health' })),
      workspaces: view.workspaces.map((ws) => rowOf(ws, false)),
    };
  }
  if (filterAt(at) === null) {
    return {
      ...unlit,
      breadcrumb: [...root, { label: MISS_LABEL }],
      workspaces: view.workspaces.map((ws) => rowOf(ws, false)),
    };
  }
  const part = partOf(view, filter);
  const lit = filter.dimension ?? 'overview';
  return {
    breadcrumb: [...root, ...filterCrumbs(filter)],
    dimensions: part.dimensions.map((d) => ({ ...d, current: d.id === lit })),
    workspaces: part.workspaces.map((ws) => rowOf(ws, false)),
    band: 'filters',
    filters: part.filters,
  };
}
