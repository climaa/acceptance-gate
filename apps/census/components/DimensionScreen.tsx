import { Pair, Text } from '@gate/ui';
import {
  DIMENSION_SUBTITLE,
  narrowOverview,
  ownSections,
  type OwnSection,
} from '@/lib/dimension-view.ts';
import {
  categorySubtitle,
  categoryTitle,
  drawsNothing,
  hiddenSections,
  nothingMeasured,
} from '@/lib/category-view.ts';
import { filterGaps, type HomeFilter } from '@/lib/filter.ts';
import { showsNextStates } from '@/lib/framework-states.ts';
import type { HomeView } from '@/lib/home.ts';
import type { Category, Dimension } from '@/lib/measurement.ts';
import { MEASURE_COMMAND } from '@/lib/overview.ts';
import { STALE_AFTER_DAYS } from '@/lib/stale.ts';
import { DIMENSION_LABEL } from '@/lib/trend.ts';
import { GapList } from './GapList';
import { Empty } from './HomeScreen';
import {
  CodeCoverageCard,
  CoverageCard,
  HealthCard,
  HealthPair,
  HotspotsCard,
  MetricsCard,
  PyramidCard,
  FrameworkStatesCard,
  StatesCard,
  StoriesCard,
} from './HomeSections';
import { SummaryCard } from './SummaryCard';
import { TrendCard } from './TrendCard';

export interface DimensionScreenProps {
  /** The repository's view, or a category's (`homeView` with one) on the category's page. */
  view: HomeView;
  dimension: Dimension;
  /** The category `view` is kept to, which the title and the gap list name; none by default. */
  category?: Category | null;
  /** A local console with `CENSUS_REFRESH_REPO`: the Screen states card can re-read. */
  refreshable?: boolean;
}

/**
 * `/dimension/<dimension>`: the home kept to one dimension. Its coverage row,
 * its metrics and its series, then the cards that are its alone, then its
 * gaps. Nothing of another dimension is drawn (`lib/dimension-view.ts`).
 * `/dimension/<dimension>/category/<category>` is the same page over that
 * category's workspaces, and says so in one line when it has nothing to draw.
 */
export function DimensionScreen({
  view,
  dimension,
  category = null,
  refreshable = false,
}: DimensionScreenProps) {
  const title =
    category === null ? DIMENSION_LABEL[dimension] : categoryTitle(category, dimension);
  if (view.state === 'empty') {
    return (
      <main className="census-main">
        <div className="census-intro">
          <Text variant="heading-1" className="census-title">
            {title}
          </Text>
        </div>
        <Empty />
      </main>
    );
  }
  const { overview: o, meta } = view;
  const own = new Set(ownSections(dimension));
  const narrowed = narrowOverview(o, dimension);
  const filter: HomeFilter = { dimension, category };
  const hidden = hiddenSections({ ...o, ...narrowed }, category);
  const shown = (section: OwnSection) =>
    own.has(section) && !hidden.has(section as never);
  const nothing =
    category !== null &&
    drawsNothing(
      hidden,
      ['coverage', 'metrics', 'trend', ...own],
      filterGaps(o.gaps, filter).length,
    );
  return (
    <main className="census-main">
      <div className="census-header">
        <div className="census-intro">
          <Text variant="heading-1" className="census-title">
            {title}
          </Text>
          <Text className="census-subtitle">
            {category === null
              ? DIMENSION_SUBTITLE[dimension]
              : categorySubtitle(category, dimension)}
          </Text>
          <Text as="p" variant="label" className="census-tools">
            {meta.tools.join(' · ')}
          </Text>
        </div>
        {meta.staleDays !== null && (
          <Text variant="body-sm" className="census-stale" role="status">
            Measured {meta.staleDays} days ago; the limit is {STALE_AFTER_DAYS}. Run{' '}
            {MEASURE_COMMAND} and commit the file.
          </Text>
        )}
        {narrowed.summary.highlights.length > 0 && (
          <SummaryCard data={narrowed.summary} />
        )}
      </div>
      {nothing && <Text>{nothingMeasured(category, dimension)}</Text>}
      <Pair>
        <Pair.Start when={!hidden.has('coverage')}>
          <CoverageCard data={narrowed.coverage} category={category} />
        </Pair.Start>
        <Pair.End when={!hidden.has('metrics')}>
          <MetricsCard data={narrowed.metrics} />
        </Pair.End>
      </Pair>
      {own.has('testPyramid') && <PyramidCard data={o.testPyramid} kinds />}
      <Pair>
        <Pair.Start when={shown('stories')}>
          <StoriesCard data={o.stories} />
        </Pair.Start>
        <Pair.End when={shown('states') && showsNextStates(o.states, o.frameworkStates)}>
          <StatesCard data={o.states} refreshable={refreshable} />
        </Pair.End>
      </Pair>
      {shown('states') &&
        o.frameworkStates.map((card) => (
          <FrameworkStatesCard key={card.framework} data={card} />
        ))}
      {narrowed.trend.length > 0 && <TrendCard series={narrowed.trend} />}
      {own.has('health') && <HealthCard data={o.health} />}
      <HealthPair
        dead={own.has('dead') ? o.dead : null}
        styling={own.has('styling') ? o.styling : null}
      />
      {shown('hotspots') && <HotspotsCard data={o.hotspots} />}
      {shown('codeCoverage') && (
        <CodeCoverageCard data={o.codeCoverage} category={category} />
      )}
      <GapList gaps={o.gaps} filter={filter} />
    </main>
  );
}
