import { CodeBlock, EmptyState, Text } from '@gate/ui';
import { NO_FILTER, type HomeFilter } from '@/lib/filter.ts';
import type { HomeView } from '@/lib/home.ts';
import { MEASURE_COMMAND } from '@/lib/overview.ts';
import { STALE_AFTER_DAYS } from '@/lib/stale.ts';
import { GapList } from './GapList';
import {
  CodeCoverageCard,
  CoverageCard,
  DeadCodeCard,
  GapPillsCard,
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

/** The line under the title once something is measured. */
export const SUBTITLE =
  "What this repository's tests, stories, scenarios and code health cover, and every gap left to file.";

export { MEASURE_COMMAND };

export interface HomeScreenProps {
  view: HomeView;
  /** The reader's `?category=`, which narrows the gap list; none by default. */
  filter?: HomeFilter;
  /** A local console with `CENSUS_REFRESH_REPO`: the Screen states card can re-read. */
  refreshable?: boolean;
  /** The Summary opened at first, as `home--summary-open` draws it; collapsed by default. */
  summaryOpen?: boolean;
}

/** What either page shows of a repository with nothing measured. */
export function Empty() {
  return (
    <EmptyState
      className="census-empty"
      message={
        <>
          <span className="census-empty__title">No measurement yet</span>
          <span className="census-empty__body">
            Nothing has been measured in this repository. Run the measure step and commit
            the file it writes.
          </span>
        </>
      }
      action={<CodeBlock>{MEASURE_COMMAND}</CodeBlock>}
    />
  );
}

/** `/`: the title, then the measured home in the board's order, or the one thing to do about nothing measured. */
export function HomeScreen({
  view,
  filter = NO_FILTER,
  refreshable = false,
  summaryOpen = false,
}: HomeScreenProps) {
  if (view.state === 'empty') {
    return (
      <main className="census-main">
        <div className="census-intro">
          <Text variant="heading-1" className="census-title">
            Census
          </Text>
        </div>
        <Empty />
      </main>
    );
  }
  const { overview: o, meta } = view;
  return (
    <main className="census-main">
      <div className="census-header">
        <div className="census-intro">
          <Text variant="heading-1" className="census-title">
            Census
          </Text>
          <Text className="census-subtitle">{SUBTITLE}</Text>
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
        <SummaryCard data={o.summary} defaultOpen={summaryOpen} />
      </div>
      <CoverageCard data={o.coverage} />
      <MetricsCard data={o.metrics} />
      <div className="census-bento">
        <PyramidCard data={o.pyramid} />
        <GapPillsCard data={o.gapPills} />
      </div>
      <StoriesCard data={o.stories} />
      <StatesCard data={o.states} refreshable={refreshable} />
      <TrendCard series={o.trend} />
      <HealthCard data={o.health} />
      <DeadCodeCard data={o.dead} />
      <StylingCard data={o.styling} />
      <HotspotsCard data={o.hotspots} />
      <CodeCoverageCard data={o.codeCoverage} />
      <GapList gaps={o.gaps} filter={filter} />
      <NotesCard notes={o.notes} rerun={o.rerun} exports={o.exports} />
    </main>
  );
}
