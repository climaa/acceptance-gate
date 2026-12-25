/**
 * What a category's page shows: the home built again from the measurement kept
 * to that category's workspaces. A dimension's page filters rows the home
 * already has (`dimension-view.ts`); a category re-aggregates them, since every
 * figure is a sum over workspaces. The two compose: a dimension's page of a
 * category narrows this overview as it narrows the home's.
 *
 * What the measurement holds for the repository alone is left out rather than
 * shown whole beside figures that are the category's: Visual's headline (its
 * story parts are not in the file), fallow's score with the dead code and
 * styling it is made of, the test counts, and everything the history tracks.
 */
import { couplingsWithin } from './accepted-couplings.ts';
import { acceptanceHeadline, codeHeadline } from './assemble.ts';
import { FEATURE_MAP, type FeatureMap } from './features.ts';
import { dimensionHref, filterHref } from './filter.ts';
import {
  DIMENSIONS,
  type Category,
  type Dimension,
  type History,
  type Measurement,
} from './measurement.ts';
import {
  coverageDetails,
  overviewOf,
  ownerOf,
  type CoverageRowView,
  type MetricRow,
  type Overview,
} from './overview.ts';
import { DIMENSION_LABEL } from './trend.ts';
import { adoptAddresses } from './workspace-address.ts';

/** A category page's title: the category, after its dimension on a dimension's page. */
export const categoryTitle = (category: Category, dimension: Dimension | null = null) =>
  dimension === null ? category : `${DIMENSION_LABEL[dimension]} · ${category}`;

/** The line under a category page's title. */
export function categorySubtitle(
  category: Category,
  dimension: Dimension | null = null,
): string {
  if (dimension === null)
    return `What this repository's ${category} have covered, and every gap left to file in them.`;
  const label = DIMENSION_LABEL[dimension];
  return `${label} in this repository's ${category}, and every ${label} gap left to file in them.`;
}

/** What a category's page says in place of its cards when none has anything to draw. */
export const nothingMeasured = (
  category: Category,
  dimension: Dimension | null = null,
) =>
  dimension === null
    ? `Nothing is measured in this repository's ${category}.`
    : `${DIMENSION_LABEL[dimension]} measures nothing in this repository's ${category}.`;

/** The coverage card's heading: the repository's, or the category's on its pages. */
export const coverageWords = (category: Category | null) =>
  category === null
    ? {
        title: 'Repository coverage',
        description:
          'How much of the repository each dimension covers. Gaps are what is left.',
      }
    : {
        title: `Coverage of ${category}`,
        description: `How much of this repository's ${category} each dimension covers. Gaps are what is left.`,
      };

const BLOCKS =
  'each block as wide as its lines, coloured by its coverage against its floor.';

/** The line under the code-coverage figure: the levels it nests, which a category's page has one fewer of. */
export const codeCoverageWords = (category: Category | null) =>
  category === null
    ? `Repository, category, workspace: ${BLOCKS}`
    : `Category, workspace: ${BLOCKS}`;

/** A card a category's page drops when the category has nothing for it. */
export type CategorySection =
  'coverage' | 'metrics' | 'stories' | 'trend' | 'hotspots' | 'codeCoverage';

type Sections = Pick<Overview, CategorySection>;

const EMPTY: Record<CategorySection, (o: Sections) => boolean> = {
  coverage: (o) => o.coverage.length === 0,
  metrics: (o) => o.metrics.length === 0,
  stories: (o) => o.stories.total === 0,
  trend: (o) => o.trend.length === 0,
  hotspots: (o) => o.hotspots.dots.length === 0,
  codeCoverage: (o) => (o.codeCoverage.children ?? []).length === 0,
};

/** Every card a category's page can drop. */
export const CATEGORY_SECTIONS = Object.keys(EMPTY) as CategorySection[];

const NONE: ReadonlySet<CategorySection> = new Set();

/**
 * The cards to leave out: none on the repository's own pages, which say so
 * when a figure is empty, and on a category's page each with nothing to draw.
 */
export function hiddenSections(
  overview: Sections,
  category: Category | null,
): ReadonlySet<CategorySection> {
  if (category === null) return NONE;
  return new Set(CATEGORY_SECTIONS.filter((section) => EMPTY[section](overview)));
}

/** Whether a page that would draw `sections` and `gaps` gaps has nothing left to draw. */
export const drawsNothing = (
  hidden: ReadonlySet<CategorySection>,
  sections: readonly string[],
  gaps: number,
) => gaps === 0 && sections.every((section) => hidden.has(section as CategorySection));

/** A category's page has no past: the history tracks the repository's headlines. */
const NO_HISTORY: History = { schema: 1, points: [] };

/**
 * The measurement kept to one category: its workspaces, their gaps, and the
 * hotspots and refactor targets under them. Their pages stay where the whole
 * measurement addresses them.
 */
export function narrowMeasurement(m: Measurement, category: Category): Measurement {
  const workspaces = m.workspaces.filter((ws) => ws.category === category);
  const names = new Set(workspaces.map((ws) => ws.name));
  const within = ({ path }: { path: string }) => ownerOf(m, path)?.category === category;
  const narrowed = {
    ...m,
    workspaces,
    gaps: m.gaps.filter((gap) => names.has(gap.workspace)),
    health: {
      ...m.health,
      hotspots: m.health.hotspots.filter(within),
      refactorTargets: m.health.refactorTargets.filter(within),
      ...(m.health.acceptedCouplings && {
        acceptedCouplings: couplingsWithin(m.health.acceptedCouplings, (path) =>
          within({ path }),
        ),
      }),
    },
  };
  adoptAddresses(narrowed, m);
  return narrowed;
}

/** The headlines a category can recompute exactly: Code's lines and Acceptance's apps. */
function coverageOf(m: Measurement, map: FeatureMap): CoverageRowView[] {
  const details = coverageDetails(m, map);
  const values = { code: codeHeadline(m), acceptance: acceptanceHeadline(m, map) };
  return (['code', 'acceptance'] as const).flatMap((dimension) => {
    const value = values[dimension];
    return value === null
      ? []
      : [
          {
            dimension,
            name: DIMENSION_LABEL[dimension],
            detail: details[dimension],
            value,
          },
        ];
  });
}

/** A count of nothing: `0 / 0` says no workspace of the category has the thing counted. */
const OF_NOTHING = / \/ 0$/;

/** A row that counts a dimension's gaps rather than measuring it. */
const countsGaps = (row: MetricRow) => row.key.startsWith('gaps-');

/**
 * The metric rows that are sums over workspaces, as of now: fallow's score is
 * the repository's, and no row has a change, since nothing here has a past. A
 * dimension's gap count stays only beside a figure of that dimension: one the
 * category measures nothing of has no gaps to count, only nothing to show.
 */
function metricsOf(rows: readonly MetricRow[], code: number | null): MetricRow[] {
  const kept = rows
    .filter((row) => row.key !== 'score' && !OF_NOTHING.test(row.value))
    .flatMap((row) => {
      if (row.key !== 'code') return [row];
      return code === null ? [] : [{ ...row, value: String(code) }];
    });
  const measured = new Set(kept.filter((row) => !countsGaps(row)).map((row) => row.of));
  return kept
    .filter((row) => !countsGaps(row) || measured.has(row.of))
    .map((row) => ({ ...row, change: '—', period: 'now' }));
}

/** The code-coverage figure with the category as its root, in place of the repository. */
function coverageFigure(figure: Overview['codeCoverage'], category: Category) {
  const [only] = figure.children ?? [];
  return { ...figure, label: category, children: only?.children ?? [] };
}

/** A summary line's page kept to the category: a dimension's page of it. */
function withinCategory(href: string | undefined, category: Category) {
  const dimension = DIMENSIONS.find((d) => href === dimensionHref(d));
  return dimension === undefined ? href : filterHref({ dimension, category });
}

/** The home's overview for one category; `opts` as `overviewOf` takes them. */
export function categoryOverview(
  m: Measurement,
  category: Category,
  { map = FEATURE_MAP }: { map?: FeatureMap } = {},
): Overview {
  const narrowed = narrowMeasurement(m, category);
  const overview = overviewOf(narrowed, NO_HISTORY, { map });
  return {
    ...overview,
    summary: {
      ...overview.summary,
      highlights: overview.summary.highlights
        .filter((h) => h.tone !== 'health')
        .map((h) => ({ ...h, href: withinCategory(h.href, category) })),
    },
    coverage: coverageOf(narrowed, map),
    metrics: metricsOf(overview.metrics, codeHeadline(narrowed)),
    testPyramid: null,
    trend: [],
    health: null,
    dead: null,
    styling: null,
    hotspots: {
      ...overview.hotspots,
      complexity: { ...overview.hotspots.complexity, label: category },
    },
    codeCoverage: coverageFigure(overview.codeCoverage, category),
  };
}
