/**
 * What the shell and the home draw, as plain data: the components take these
 * and own no rule of their own. Pure — `now` is the caller's, so the stale rule
 * is decided once, at build.
 */
import type { Committed } from './committed.ts';
import { isCore, type LockedRow, lockedRows } from './core-packages.ts';
import { categoryOverview, narrowMeasurement } from './category-view.ts';
import {
  CATEGORIES,
  DIMENSIONS,
  type Category,
  type Dimension,
  type Measurement,
  type Workspace,
} from './measurement.ts';
import { utcDate } from './dates.ts';
import { filterHref } from './filter.ts';
import { overviewOf, type Overview } from './overview.ts';
import { searchIndex, type SearchIndex } from './search.ts';
import { ageInDays, isStale } from './stale.ts';
import { workspaceHref, workspaceSlug } from './workspace-address.ts';
import { type SectionKey, workspaceSections } from './workspace-sections.ts';
import { workspaceView } from './workspace.ts';

import { githubOf, REPOSITORY } from './repository.ts';

const DIMENSION_LABEL: Record<Dimension, string> = {
  code: 'Code',
  visual: 'Visual',
  acceptance: 'Acceptance',
  health: 'Health',
};

/** The runtime is recorded beside the tools but measures nothing. */
const RUNTIMES = new Set(['node']);

/** One sidebar row: the overview, or a dimension with its open gaps. */
export interface ShellDimension {
  id: 'overview' | Dimension;
  label: string;
  href: string;
  /** Open gaps; absent when nothing is measured. */
  count?: number;
  current: boolean;
}

/** One sidebar workspace row, grouped by its category. */
export interface ShellWorkspace {
  name: string;
  href: string;
  category: Workspace['category'];
  /** Listed under the sidebar's `core`, whatever its category (`core-packages.ts`). */
  core: boolean;
  /** Its Code dimension's state: gaps and the coverage floor never change it. */
  status: Workspace['dimensions']['code']['state'];
  /** Its page's sections, which the sidebar lists while that page is open. */
  sections: SectionKey[];
}

export interface FilterOption {
  value: string;
  label: string;
}

export interface MeasurementMeta {
  commit: { short: string; href: string };
  /** `21 Nov 2026`, in UTC. */
  date: string;
  /** The measurement's age in days when it is stale, else `null`. */
  staleDays: number | null;
  /** `vitest 5.0.5`, one per measuring tool, in the file's order. */
  tools: string[];
}

interface ViewBase {
  dimensions: ShellDimension[];
  workspaces: ShellWorkspace[];
  /** The rows the sidebar shows locked: what a child leaves to its parent. */
  locked: LockedRow[];
  githubHref: string;
  /** The measured repository's name, `acceptance-gate` before any measurement. */
  repoName: string;
}

/** The band's three strips. */
export interface BandFilters {
  dimensions: FilterOption[];
  /** The same, without the counts: what a phone's band has room for. */
  dimensionsShort: FilterOption[];
  categories: FilterOption[];
}

/** What the frame draws of one category on its pages: its counts, its links, its workspaces. */
export interface CategoryFrame {
  dimensions: ShellDimension[];
  workspaces: ShellWorkspace[];
  locked: LockedRow[];
  filters: BandFilters;
}

export type HomeView =
  | (ViewBase & { state: 'empty' })
  | (ViewBase & {
      state: 'measured';
      filters: BandFilters;
      /**
       * The frame of each category's pages. The root layout loads one view for
       * every page and only the browser knows the address, so all three ride along.
       */
      byCategory: Record<Category, CategoryFrame>;
      meta: MeasurementMeta;
      overview: Overview;
      search: SearchIndex;
    });

/**
 * The view the frame's client components are given: the home's view without its
 * overview, which only the home page draws, on the server. Every page's HTML
 * carries what crosses to the browser, so the overview stays behind.
 */
export type ShellView =
  | Extract<HomeView, { state: 'empty' }>
  | Omit<Extract<HomeView, { state: 'measured' }>, 'overview'>;

/** `view` as the frame's client components take it. */
export function shellViewOf(view: HomeView): ShellView {
  if (view.state === 'empty') return view;
  const { overview: _drawnByTheHome, ...shell } = view;
  return shell;
}

/** `climaa/acceptance-gate` → `acceptance-gate`. */
const nameOf = (repo: string) => String(repo.split('/').at(-1));

function gapCounts(measurement: Measurement) {
  const counts = Object.fromEntries(DIMENSIONS.map((d) => [d, 0])) as Record<
    Dimension,
    number
  >;
  for (const gap of measurement.gaps) counts[gap.dimension] += 1;
  return { total: measurement.gaps.length, counts };
}

/** The sidebar's rows; within `category` each links to that category's page of it. */
function shellDimensions(
  measurement: Measurement | null,
  category: Category | null = null,
): ShellDimension[] {
  const gaps = measurement === null ? null : gapCounts(measurement);
  return [
    {
      id: 'overview',
      label: 'Overview',
      href: filterHref({ dimension: null, category }),
      count: gaps?.total,
      current: true,
    },
    ...DIMENSIONS.map((dimension) => ({
      id: dimension,
      label: DIMENSION_LABEL[dimension],
      href: filterHref({ dimension, category }),
      count: gaps?.counts[dimension],
      current: false,
    })),
  ];
}

function metaOf(measurement: Measurement, now: number): MeasurementMeta {
  return {
    commit: {
      short: measurement.commit.slice(0, 7),
      href: `${githubOf(measurement.repo)}/commit/${measurement.commit}`,
    },
    date: utcDate(measurement.measuredAt),
    staleDays: isStale(measurement.measuredAt, now)
      ? ageInDays(measurement.measuredAt, now)
      : null,
    tools: Object.entries(measurement.tools)
      .filter(([tool]) => !RUNTIMES.has(tool))
      .map(([tool, version]) => `${tool} ${version}`),
  };
}

/**
 * The sidebar's rows. Only the repository's frame carries each page's sections:
 * a category's frame lights no workspace, so its rows carry none.
 */
function shellWorkspaces(measurement: Measurement, sectioned: boolean): ShellWorkspace[] {
  return measurement.workspaces.map((ws) => {
    const view = sectioned
      ? workspaceView(measurement, workspaceSlug(measurement, ws))
      : null;
    return {
      name: ws.name,
      href: workspaceHref(measurement, ws),
      category: ws.category,
      core: isCore(measurement, ws),
      status: ws.dimensions.code.state,
      sections: view === null ? [] : workspaceSections(view),
    };
  });
}

function filtersOf(measurement: Measurement): BandFilters {
  const { total, counts } = gapCounts(measurement);
  return {
    dimensions: [
      { value: 'all', label: `All ${total}` },
      ...DIMENSIONS.map((d) => ({
        value: d,
        label: `${DIMENSION_LABEL[d]} ${counts[d]}`,
      })),
    ],
    dimensionsShort: [
      { value: 'all', label: 'All' },
      ...DIMENSIONS.map((d) => ({ value: d, label: DIMENSION_LABEL[d] })),
    ],
    categories: [
      { value: 'all', label: 'All' },
      ...CATEGORIES.map((category) => ({ value: category, label: category })),
    ],
  };
}

function categoryFrames(measurement: Measurement): Record<Category, CategoryFrame> {
  const frame = (category: Category): CategoryFrame => {
    const narrowed = narrowMeasurement(measurement, category);
    return {
      dimensions: shellDimensions(narrowed, category),
      workspaces: shellWorkspaces(narrowed, false),
      locked: lockedRows(measurement).filter((row) => row.category === category),
      filters: filtersOf(narrowed),
    };
  };
  return {
    packages: frame('packages'),
    apps: frame('apps'),
    scripts: frame('scripts'),
  };
}

/**
 * The home's view of what is committed, at build time `now`. With a `category`
 * the overview is that category's (`category-view.ts`); the frame's own fields
 * stay the repository's, since the frame picks its category by the address.
 */
export function homeView(
  committed: Committed,
  now: number,
  category: Category | null = null,
): HomeView {
  if (committed.state === 'empty') {
    return {
      state: 'empty',
      dimensions: shellDimensions(null),
      workspaces: [],
      locked: [],
      githubHref: githubOf(REPOSITORY),
      repoName: nameOf(REPOSITORY),
    };
  }
  const { measurement, history, map } = committed;
  return {
    state: 'measured',
    dimensions: shellDimensions(measurement),
    workspaces: shellWorkspaces(measurement, true),
    locked: lockedRows(measurement),
    githubHref: githubOf(measurement.repo),
    repoName: nameOf(measurement.repo),
    filters: filtersOf(measurement),
    byCategory: categoryFrames(measurement),
    meta: metaOf(measurement, now),
    overview:
      category === null
        ? overviewOf(measurement, history, { map })
        : categoryOverview(measurement, category, { map }),
    search: searchIndex(measurement, map),
  };
}
