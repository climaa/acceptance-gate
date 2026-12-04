import { Text } from '@gate/ui';
import {
  DIMENSION_SUBTITLE,
  narrowMarkdown,
  narrowOverview,
  ownSections,
} from '@/lib/dimension-view.ts';
import type { HomeFilter } from '@/lib/filter.ts';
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
  DeadCodeCard,
  HealthCard,
  HotspotsCard,
  MetricsCard,
  NotesCard,
  PyramidCard,
  StatesCard,
  StoriesCard,
  StylingCard,
} from './HomeSections';
import { SummaryCard } from './SummaryCard';
import { TrendCard } from './TrendCard';

export interface DimensionScreenProps {
  view: HomeView;
  dimension: Dimension;
  /** The reader's `?category=`, which narrows the gap list; none by default. */
  category?: Category | null;
  /** A local console with `CENSUS_REFRESH_REPO`: the Screen states card can re-read. */
  refreshable?: boolean;
}

/**
 * `/dimension/<dimension>`: the home kept to one dimension. Its coverage row,
 * its metrics and its series, then the cards that are its alone, then its
 * gaps. Nothing of another dimension is drawn (`lib/dimension-view.ts`).
 */
export function DimensionScreen({
  view,
  dimension,
  category = null,
  refreshable = false,
}: DimensionScreenProps) {
  const title = DIMENSION_LABEL[dimension];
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
  return (
    <main className="census-main">
      <div className="census-header">
        <div className="census-intro">
          <Text variant="heading-1" className="census-title">
            {title}
          </Text>
          <Text className="census-subtitle">{DIMENSION_SUBTITLE[dimension]}</Text>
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
      <CoverageCard data={narrowed.coverage} />
      <MetricsCard data={narrowed.metrics} />
      {own.has('testPyramid') && o.testPyramid !== null && (
        <PyramidCard data={o.testPyramid} kinds />
      )}
      {own.has('stories') && <StoriesCard data={o.stories} />}
      {own.has('states') && <StatesCard data={o.states} refreshable={refreshable} />}
      {narrowed.trend.length > 0 && <TrendCard series={narrowed.trend} />}
      {own.has('health') && <HealthCard data={o.health} />}
      {own.has('dead') && <DeadCodeCard data={o.dead} />}
      {own.has('styling') && <StylingCard data={o.styling} />}
      {own.has('hotspots') && <HotspotsCard data={o.hotspots} />}
      {own.has('codeCoverage') && <CodeCoverageCard data={o.codeCoverage} />}
      <GapList gaps={o.gaps} filter={filter} />
      <NotesCard
        notes={o.notes}
        rerun={o.rerun}
        exports={{
          ...o.exports,
          markdown: narrowMarkdown(o.exports.markdown, dimension),
        }}
      />
    </main>
  );
}
