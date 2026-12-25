import { Badge } from '@gate/ui';
import {
  Hotspots,
  Meter,
  Pair,
  PenaltyBars,
  ProfileBar,
  SparkStat,
  StatePies,
  StoriesList,
} from '@gate/ui-extend';
import clsx from 'clsx';

import { PyramidFigure } from '@/app/_components/PyramidScene';
import { codeCoverageWords, coverageWords } from '@/lib/category-view.ts';
import { LinkedCoverageList, LinkedGapPills, LinkedTable } from './DimensionLink';
import type { Category } from '@/lib/measurement.ts';
import type { FrameworkStatesView } from '@/lib/framework-states.ts';
import {
  WINDOW,
  type NamedCount,
  type Overview,
  type StatesView,
} from '@/lib/overview.ts';
import { CopyPrompt } from './CopyPrompt';
import { RefactorTargets } from './RefactorTargets';
import { NEXT_STATES_TITLE, RefreshableStates } from './RefreshableStates';
import { RouteRows } from './RouteRows';
import { RowChevron, RowName } from './RowLink';
import { SectionCard } from './SectionCard';
import { TallIcicle } from './TallIcicle';

/** How tall the home's phone tile draws each figure, in CSS px. */
const COMPLEXITY_HEIGHT = 820;
const CODE_COVERAGE_HEIGHT = 720;

type Of<K extends keyof Overview> = { data: Overview[K] };

/** What a card is kept to: a category on its pages, the repository everywhere else. */
type Kept = { category?: Category | null };

/**
 * The dimensions' meters: all four on the home, one on a dimension's page, and
 * on a category's page the ones that category can recompute, named for it.
 */
export function CoverageCard({ data, category = null }: Of<'coverage'> & Kept) {
  const words = coverageWords(category);
  return (
    <div className="census-coverage">
      <LinkedCoverageList
        title={words.title}
        description={words.description}
        rows={data}
        window={WINDOW}
      />
    </div>
  );
}

const METRIC_COLUMNS = [
  { header: 'Dimension' },
  { header: 'Metric' },
  { header: 'Value', numeric: true },
  { header: 'Unit' },
  { header: 'Change', numeric: true },
  { header: 'Period' },
] as const;

/**
 * `brief`: the home's full-width card keeps the phone's three columns, dimension,
 * metric and value; a dimension's page shows the unit, change and period too.
 */
export function MetricsCard({
  data,
  brief = false,
}: Of<'metrics'> & { brief?: boolean }) {
  return (
    <SectionCard
      title="Metrics"
      description="The same figures as a table: what the bars and pies above show, readable without them."
    >
      <LinkedTable
        className={brief ? 'census-metrics census-metrics--brief' : 'census-metrics'}
        label="Metrics"
        columns={METRIC_COLUMNS}
        rows={data.map((r) => ({
          key: r.key,
          of: r.of,
          cells: [r.dimension, r.metric, r.value, r.unit, r.change, r.period],
        }))}
      />
    </SectionCard>
  );
}

/** What an integration test is, in the card's one line. */
const TEST_KINDS_DESCRIPTION =
  'Unit, integration and end-to-end tests. A test is integration when its file renders a component, starts a process, writes to disk, or opens a server, a database or a browser.';

/**
 * The Code page's pyramid: vitest cases by kind, unit and integration, under the
 * acceptance suite's scenarios. The home draws none: a figure stacking cases,
 * screenshots and scenarios counts three units, and so is not a pyramid.
 */
export function PyramidCard({ data }: Of<'testPyramid'>) {
  if (data === null) return null;
  return (
    <SectionCard
      className="census-pyramid"
      title="Testing pyramid"
      description={TEST_KINDS_DESCRIPTION}
    >
      <PyramidFigure bands={data.bands} />
      {data.caption !== undefined && <p className="census-caption">{data.caption}</p>}
    </SectionCard>
  );
}

export function GapPillsCard({ data }: Of<'gapPills'>) {
  return (
    <SectionCard
      className="census-gap-pills"
      title="Gaps by dimension"
      description={data.caption}
    >
      <LinkedGapPills gaps={data.gaps} />
    </SectionCard>
  );
}

export function StoriesCard({ data }: Of<'stories'>) {
  return (
    <SectionCard
      title="Stories"
      description="Components a story renders. One without a story has no tile, no baseline and no visual test."
    >
      <StoriesList workspaces={data.workspaces} />
    </SectionCard>
  );
}

/**
 * An app's App Router card, on its own page. `refreshable` only in a local
 * console (`CENSUS_REFRESH_REPO` set): the card then re-reads `workspace`'s route
 * states from origin/main. Without it, as built.
 */
export function StatesCard({
  data,
  refreshable = false,
  workspace,
  titleId,
}: {
  data: StatesView;
  refreshable?: boolean;
  workspace?: string;
  /** The title's id, where a link jumps to the card. */
  titleId?: string;
}) {
  const id = titleId === undefined ? {} : { titleId };
  if (refreshable) {
    return (
      <RefreshableStates
        data={data}
        {...(workspace === undefined ? {} : { workspace })}
        {...id}
      />
    );
  }
  return (
    <SectionCard title={NEXT_STATES_TITLE} mark="next" description={data.caption} {...id}>
      <StatePies states={data.pies} />
      {data.withoutLoading.length > 0 && (
        <div className="census-routes">
          <h3 className="census-subtitle-caps">{data.heading}</h3>
          <RouteRows rows={data.withoutLoading} />
        </div>
      )}
    </SectionCard>
  );
}

/**
 * A Screen states card of another collector: the Pages Router's and Expo
 * Router's two pies (no loading file) and their routes without error, or a
 * single-page app's line saying nothing could be read.
 */
export function FrameworkStatesCard({
  data,
  titleId,
}: {
  data: FrameworkStatesView;
  /** The title's id, where a link jumps to the card. */
  titleId?: string;
}) {
  return (
    <SectionCard
      title={data.title}
      {...(titleId === undefined ? {} : { titleId })}
      mark={data.mark}
      description={data.caption}
      className="census-framework-states"
    >
      {data.pies.length > 0 && <StatePies states={data.pies} />}
      {data.withoutError.length > 0 && (
        <div className="census-routes">
          <h3 className="census-subtitle-caps">{data.heading}</h3>
          <RouteRows rows={data.withoutError} />
        </div>
      )}
    </SectionCard>
  );
}

/** The framework cards two to a row from 1280 px, like the cards above them; an odd last one alone. */
export function FrameworkStatesCards({
  cards,
  titleId,
}: {
  cards: readonly FrameworkStatesView[];
  /** The first card's title id, where a link jumps to the cards. */
  titleId?: string;
}) {
  const pairs = cards.flatMap((card, i) => (i % 2 === 0 ? [cards.slice(i, i + 2)] : []));
  const first = titleId === undefined ? {} : { titleId };
  return pairs.map(([start, end], i) => (
    <Pair key={start?.framework}>
      <Pair.Start when={start}>
        {(card) => <FrameworkStatesCard data={card} {...(i === 0 ? first : {})} />}
      </Pair.Start>
      <Pair.End when={end}>{(card) => <FrameworkStatesCard data={card} />}</Pair.End>
    </Pair>
  ));
}

/** A Health headline: fallow's score and grade, else the functions over the ceiling. */
interface Headline {
  score?: number;
  grade?: string;
  /** Shown where no score was measured, as for Python, which fallow does not read. */
  overCeiling?: number;
  source: string;
}

/** What the score block shows: fallow's score and grade, else the functions over the ceiling. */
function headlineOf(data: Headline) {
  if (data.score !== undefined && data.grade !== undefined)
    return { label: 'Score', value: data.score, unit: data.grade };
  return { label: 'Over the ceiling', value: data.overCeiling ?? 0, unit: 'over 20' };
}

function Score({ data }: { data: Headline }) {
  const { label, value, unit } = headlineOf(data);
  return (
    <div className="census-score">
      <p className="census-subtitle-caps">{label}</p>
      <p className="census-score__value">
        {value} <span className="census-score__grade">{unit}</span>
      </p>
      <p className="census-caption">{data.source}</p>
    </div>
  );
}

/** The score beside what costs points; alone when no penalty was recorded. */
export function PenalisedScore({
  data,
}: {
  data: Headline & { penalties: { name: string; points: number }[] };
}) {
  const score = <Score data={data} />;
  if (data.penalties.length === 0) return score;
  return (
    <div className="census-split">
      {score}
      <PenaltyBars title="What costs points" penalties={data.penalties} />
    </div>
  );
}

export function HealthCard({ data }: Of<'health'>) {
  if (data === null) return null;
  return (
    <SectionCard
      title="Code health"
      description={
        data.score === undefined
          ? 'The functions over the cognitive ceiling of 20, and the dead code.'
          : "fallow's score for the repository, what it loses points on, and the shape of its functions."
      }
    >
      {data.score === undefined ? (
        <Score data={data} />
      ) : (
        <div className="census-split">
          <Score data={data} />
          <PenaltyBars title="What costs points" penalties={data.penalties} />
        </div>
      )}
      {data.unitSize && (
        <ProfileBar
          title="Function size"
          unit="lines per function"
          shares={data.unitSize}
        />
      )}
      {data.interfacing && (
        <ProfileBar
          title="Function parameters"
          unit="arguments per function"
          shares={data.interfacing}
        />
      )}
      <ul className="census-sparks">
        {data.sparks.map((s) => (
          <li key={s.label}>
            <SparkStat
              label={s.label}
              value={
                s.aside === undefined ? (
                  s.value
                ) : (
                  <span className="census-sparks__value">
                    {s.value} <span className="census-sparks__aside">{s.aside}</span>
                  </span>
                )
              }
              delta={s.delta}
              better={s.better}
              window="in 30 days"
              series={s.series}
            />
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

/**
 * Named counts, one a row. Where any row opens a page, a row that opens none keeps
 * the chevron's place empty, so the figures stay in one column.
 */
function CountRows({ rows }: { rows: readonly NamedCount[] }) {
  const links = rows.some((row) => row.href !== undefined);
  return (
    <ul className="census-counts">
      {rows.map((row) => (
        <li
          key={row.name}
          className={clsx('census-count', row.href !== undefined && 'census-row-link')}
        >
          <span className="census-count__name">
            <strong>
              <RowName href={row.href}>{row.name}</RowName>
            </strong>
            <span>{row.detail}</span>
          </span>
          {row.share !== undefined && (
            <Meter className="census-count__meter" label={row.name} value={row.share} />
          )}
          <span className="census-count__value">
            {row.value}
            {links && <RowChevron href={row.href} />}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function DeadCodeCard({ data }: Of<'dead'>) {
  if (data === null) return null;
  return (
    <SectionCard
      title="Dead code"
      {...(data.href === undefined ? {} : { titleHref: data.href })}
      description="What nothing imports. Each one is a removal or an issue."
    >
      <CountRows rows={data.rows} />
      {!data.boundariesConfigured && (
        <div className="census-boundaries">
          <div className="census-boundaries__note">
            <Badge tone="dashed">boundaries not configured</Badge>
            <p className="census-caption">architecture rules are not measured</p>
          </div>
          {data.boundariesPrompt !== undefined && (
            <CopyPrompt
              prompt={data.boundariesPrompt}
              label="Copy /sc:implement prompt for boundaries"
              statusClassName="ds-visually-hidden"
            />
          )}
        </div>
      )}
    </SectionCard>
  );
}

export function StylingCard({ data }: Of<'styling'>) {
  if (data === null) return null;
  return (
    <SectionCard
      title="Styling health"
      {...(data.href === undefined ? {} : { titleHref: data.href })}
      description="fallow --css: how well the CSS keeps to the design tokens."
    >
      <PenalisedScore data={data} />
      <CountRows rows={data.findings} />
    </SectionCard>
  );
}

/**
 * Dead code and styling health, a pair the desktop tile sets side by side; with one
 * of them unmeasured, the other stands alone.
 */
export function HealthPair({
  dead,
  styling,
}: {
  dead: Overview['dead'];
  styling: Overview['styling'];
}) {
  return (
    <Pair>
      <Pair.Start when={dead}>{(data) => <DeadCodeCard data={data} />}</Pair.Start>
      <Pair.End when={styling}>{(data) => <StylingCard data={data} />}</Pair.End>
    </Pair>
  );
}

export function HotspotsCard({ data }: Of<'hotspots'>) {
  return (
    <SectionCard
      title="Hotspots"
      description="Files that are both complex and often changed."
    >
      <Hotspots
        hotspots={data.dots}
        xLabel="commits in 6 months →"
        yLabel="complexity density ↑"
        quadrantLabel="refactor here"
        label="Hotspots"
      />
      <h3 className="census-subtitle-caps">Complexity by folder</h3>
      <TallIcicle
        className="census-icicle--complexity"
        root={data.complexity}
        label="Complexity by folder"
        height={COMPLEXITY_HEIGHT}
      />
      <RefactorTargets
        targets={data.targets}
        count={data.targetCount}
        accepted={data.accepted}
      />
    </SectionCard>
  );
}

export function CodeCoverageCard({ data, category = null }: Of<'codeCoverage'> & Kept) {
  return (
    <SectionCard
      title="Code coverage by workspace"
      description={codeCoverageWords(category)}
    >
      <ul className="census-legend">
        <li>
          <Badge tone="success">at or over the floor</Badge>
        </li>
        <li>
          <Badge tone="warning">under the floor</Badge>
        </li>
        <li>
          <Badge tone="danger">unmeasured</Badge>
        </li>
      </ul>
      <TallIcicle
        root={data}
        label="Code coverage by workspace"
        height={CODE_COVERAGE_HEIGHT}
      />
    </SectionCard>
  );
}
