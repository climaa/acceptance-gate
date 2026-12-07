import { CodeBlock, EmptyState, Text } from '@gate/ui';
import {
  CATEGORY_SECTIONS,
  categorySubtitle,
  categoryTitle,
  drawsNothing,
  hiddenSections,
  nothingMeasured,
} from '@/lib/category-view.ts';
import type { HomeFilter } from '@/lib/filter.ts';
import type { HomeView } from '@/lib/home.ts';
import type { Category } from '@/lib/measurement.ts';
import { MEASURE_COMMAND } from '@/lib/overview.ts';
import { STALE_AFTER_DAYS } from '@/lib/stale.ts';
import { DimensionLinkProvider } from './DimensionLink';
import { GapList } from './GapList';
import {
  CodeCoverageCard,
  CoverageCard,
  GapPillsCard,
  HealthCard,
  HealthPair,
  HotspotsCard,
  MetricsCard,
  StoriesCard,
} from './HomeSections';
import { SummaryCard } from './SummaryCard';
import { TrendCard } from './TrendCard';

/** The line under the title once something is measured. */
export const SUBTITLE =
  "What this repository's tests, stories, scenarios and code health cover, and every gap left to file.";

export { MEASURE_COMMAND };

export interface HomeScreenProps {
  /** The repository's view, or a category's (`homeView` with one) on `/category/<category>`. */
  view: HomeView;
  /** The category `view` is kept to, which the title and the gap list name; none by default, which lists no gaps. */
  category?: Category | null;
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

/**
 * `/`: the title, then the measured home in the board's order: coverage beside
 * the gaps it leaves, the metrics table under both, the three linked on one
 * active dimension (`DimensionLink`), or the one thing
 * to do about nothing measured. The home counts its gaps, one metrics row per
 * dimension, and lists none: each dimension's page lists its own.
 * `/category/<category>` is the same page built from that category's
 * workspaces, without the cards a category has nothing for
 * (`lib/category-view.ts`), and lists the category's gaps.
 */
export function HomeScreen({
  view,
  category = null,
  summaryOpen = false,
}: HomeScreenProps) {
  const title = category === null ? 'Census' : categoryTitle(category);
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
  const filter: HomeFilter = { dimension: null, category };
  const hidden = hiddenSections(o, category);
  const nothing =
    category !== null && drawsNothing(hidden, CATEGORY_SECTIONS, o.gaps.length);
  return (
    <main className="census-main">
      <div className="census-header">
        <div className="census-intro">
          <Text variant="heading-1" className="census-title">
            {title}
          </Text>
          <Text className="census-subtitle">
            {category === null ? SUBTITLE : categorySubtitle(category)}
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
        {o.summary.highlights.length > 0 && (
          <SummaryCard data={o.summary} defaultOpen={summaryOpen} />
        )}
      </div>
      {nothing && <Text>{nothingMeasured(category)}</Text>}
      <DimensionLinkProvider>
        {hidden.has('coverage') ? (
          <GapPillsCard data={o.gapPills} />
        ) : (
          <div className="census-bento">
            <CoverageCard data={o.coverage} category={category} />
            <GapPillsCard data={o.gapPills} />
          </div>
        )}
        {!hidden.has('metrics') && <MetricsCard data={o.metrics} brief />}
      </DimensionLinkProvider>
      {!hidden.has('stories') && <StoriesCard data={o.stories} />}
      {!hidden.has('trend') && <TrendCard series={o.trend} />}
      <HealthCard data={o.health} />
      <HealthPair dead={o.dead} styling={o.styling} />
      {!hidden.has('hotspots') && <HotspotsCard data={o.hotspots} />}
      {!hidden.has('codeCoverage') && (
        <CodeCoverageCard data={o.codeCoverage} category={category} />
      )}
      {category !== null && <GapList gaps={o.gaps} filter={filter} />}
    </main>
  );
}
