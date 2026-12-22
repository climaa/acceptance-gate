import {
  Badge,
  type BadgeTone,
  EmptyState,
  Pie,
  PieSwatch,
  type PieTone,
  Text,
} from '@gate/ui';
import clsx from 'clsx';

import { DEAD_CODE_TITLE, DEAD_KIND_NAME, type DeadKind } from '@/lib/dead-code-pages.ts';
import { PRIORITIES, type Priority } from '@/lib/dead-code-prompt.ts';
import {
  type DeadCodeView,
  type DeadGroup,
  type DeadKindRow,
  type DeadKindView,
  PRIORITY_LABEL,
  PRIORITY_MEANING,
  type Split,
} from '@/lib/dead-code-view.ts';
import type { HomeView } from '@/lib/home.ts';
import { MEASURE_COMMAND } from '@/lib/overview.ts';
import { CopyPrompt } from './CopyPrompt';
import { DeadItems } from './DeadItems';
import { Empty } from './HomeScreen';
import { RowChevron, RowName } from './RowLink';
import { SectionCard } from './SectionCard';

const TONE: Readonly<Record<Priority, BadgeTone>> = {
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
  verify: 'dashed',
};

/** Each kind's colour, whatever its rank, so a fix never repaints the others. */
const KIND_TONE: Readonly<Record<DeadKind, PieTone>> = {
  exports: 'chart',
  files: 'chart-2',
  types: 'chart-3',
  'unlisted-dependencies': 'chart-4',
  cycles: 'rest',
};

const NO_PATHS = (
  <>
    This measurement kept the counts and not the paths. Run {MEASURE_COMMAND} to list
    them.
  </>
);

function Intro({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="census-intro">
      <Text variant="heading-1" className="census-title">
        {title}
      </Text>
      <Text className="census-subtitle">{lead}</Text>
    </div>
  );
}

function PriorityCard({ split }: { split: Split }) {
  return (
    <SectionCard title="By priority">
      <ul className="census-priorities">
        {PRIORITIES.map((priority) => (
          <li key={priority} className="census-priority">
            <Badge tone={TONE[priority]}>{PRIORITY_LABEL[priority]}</Badge>
            <strong
              className={clsx(
                'census-priority__count',
                split[priority] === 0 && 'census-figure--none',
              )}
            >
              {split[priority]}
            </strong>
            <span className="census-priority__meaning">{PRIORITY_MEANING[priority]}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function KindRow({ row }: { row: DeadKindRow }) {
  const none = row.count === 0;
  const detail = none ? 'none' : row.split;
  return (
    <li className={clsx('census-kind', row.href !== undefined && 'census-row-link')}>
      <PieSwatch {...(none ? {} : { tone: KIND_TONE[row.kind] })} />
      <span className="census-kind__name">
        <strong>
          <RowName href={row.href}>{row.title}</RowName>
        </strong>
        {detail !== null && <span>{detail}</span>}
      </span>
      <span className={clsx('census-kind__count', none && 'census-figure--none')}>
        {row.count}
      </span>
      <RowChevron href={row.href} />
    </li>
  );
}

/** The pie and, as its legend, a row per kind that opens the kind's page. */
function KindCard({ rows }: Pick<DeadCodeView, 'rows'>) {
  return (
    <SectionCard title="By kind">
      <div className="census-kinds">
        <Pie
          slices={rows.map(({ kind, count }) => ({
            key: kind,
            value: count,
            tone: KIND_TONE[kind],
          }))}
        />
        <ul className="census-kinds__rows">
          {rows.map((row) => (
            <KindRow key={row.kind} row={row} />
          ))}
        </ul>
      </div>
    </SectionCard>
  );
}

function GroupCard({ kind, group }: { kind: DeadKind; group: DeadGroup }) {
  const label = PRIORITY_LABEL[group.priority];
  const command = group.prompt.split(' ')[0];
  return (
    <section className={clsx('census-card', `census-dead--${kind}`)}>
      <div className="census-dead__head">
        <h2 className="census-dead__title">
          <Badge tone={TONE[group.priority]}>{label}</Badge>{' '}
          <span className="ds-visually-hidden">priority: </span>
          {group.count}
        </h2>
        <CopyPrompt
          prompt={group.prompt}
          label={`Copy ${command} prompt for all ${group.count} ${label} ${DEAD_KIND_NAME[kind].title.toLowerCase()}`}
          statusClassName="ds-visually-hidden"
        />
      </div>
      <DeadItems items={group.items} />
    </section>
  );
}

/** The dead code of a measured repository, or `null` with nothing committed. */
const pagesOf = (view: HomeView): DeadCodeView | null =>
  view.state === 'empty' ? null : (view.overview.dead?.pages ?? null);

const Unmeasured = ({ title }: { title: string }) => (
  <main className="census-main">
    <div className="census-intro">
      <Text variant="heading-1" className="census-title">
        {title}
      </Text>
    </div>
    <Empty />
  </main>
);

/** `/dimension/health/dead-code`: every kind of dead code, by priority and by kind. */
export function DeadCodeScreen({ view }: { view: HomeView }) {
  const pages = pagesOf(view);
  if (pages === null) return <Unmeasured title={DEAD_CODE_TITLE} />;
  return (
    <main className="census-main">
      <Intro title={DEAD_CODE_TITLE} lead={pages.lead} />
      {pages.split !== null && <PriorityCard split={pages.split} />}
      <KindCard rows={pages.rows} />
      {pages.split === null && <Text>{NO_PATHS}</Text>}
    </main>
  );
}

function KindFindings({ page }: { page: DeadKindView }) {
  if (page.count === null || page.count === 0) {
    return <EmptyState className="census-empty" message="Nothing to list here." />;
  }
  if (page.split === null) return <Text>{NO_PATHS}</Text>;
  return (
    <>
      <PriorityCard split={page.split} />
      {page.groups.map((group) => (
        <GroupCard key={group.priority} kind={page.kind} group={group} />
      ))}
    </>
  );
}

/**
 * `/dimension/health/dead-code/<kind>`: the findings of one kind, highest priority
 * first, each with the prompt that addresses it. A kind with none still has its
 * page, which says so: its address was shared while it had some.
 */
export function DeadKindScreen({ view, kind }: { view: HomeView; kind: DeadKind }) {
  const page = pagesOf(view)?.kinds[kind];
  if (page === undefined) return <Unmeasured title={DEAD_KIND_NAME[kind].title} />;
  return (
    <main className="census-main">
      <Intro title={page.title} lead={page.lead} />
      <KindFindings page={page} />
    </main>
  );
}
