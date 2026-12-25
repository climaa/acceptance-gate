import { Badge, type BadgeTone, EmptyState, Text } from '@gate/ui';
import { Pie, PieSwatch, type PieTone } from '@gate/ui-extend';
import clsx from 'clsx';

import {
  type FindingGroup,
  type FindingsView,
  type KindRow,
  type KindView,
  PRIORITIES,
  type Priority,
  PRIORITY_LABEL,
  type Split,
} from '@/lib/findings.ts';
import type { KindPages } from '@/lib/kind-pages.ts';
import { MEASURE_COMMAND } from '@/lib/overview.ts';
import { CopyPrompt } from './CopyPrompt';
import { FindingItems } from './FindingItems';
import { Empty } from './HomeScreen';
import { RowChevron, RowName } from './RowLink';
import { SectionCard } from './SectionCard';

const TONE: Readonly<Record<Priority, BadgeTone>> = {
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
  verify: 'dashed',
};

/** What one Health card's pages say and how they draw its kinds. */
export interface FindingsLook<K extends string> {
  pages: KindPages<K>;
  /** Each kind's colour, whatever its rank, so a fix never repaints the others. */
  tones: Readonly<Record<K, PieTone>>;
  /** What each priority means here; one with no meaning is never given, nor drawn. */
  meanings: Readonly<Partial<Record<Priority, string>>>;
  /** The kinds whose names are long enough for the wide name column. */
  wide: readonly K[];
}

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

function PriorityCard({
  split,
  meanings,
}: {
  split: Split;
  meanings: FindingsLook<string>['meanings'];
}) {
  const drawn = PRIORITIES.filter((priority) => meanings[priority] !== undefined);
  return (
    <SectionCard title="By priority">
      <ul
        className={clsx(
          'census-priorities',
          drawn.length === 3 && 'census-priorities--three',
        )}
      >
        {drawn.map((priority) => (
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
            <span className="census-priority__meaning">{meanings[priority]}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function KindRowItem({ row, tone }: { row: KindRow; tone: PieTone }) {
  const none = row.count === 0;
  const detail = none ? 'none' : row.split;
  return (
    <li className={clsx('census-kind', row.href !== undefined && 'census-row-link')}>
      <PieSwatch {...(none ? {} : { tone })} />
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
function KindCard<K extends string>({
  rows,
  tones,
}: Pick<FindingsView<K>, 'rows'> & Pick<FindingsLook<K>, 'tones'>) {
  return (
    <SectionCard title="By kind">
      <div className="census-kinds">
        <Pie
          slices={rows.map(({ kind, count }) => ({
            key: kind,
            value: count,
            tone: tones[kind],
          }))}
        />
        <ul className="census-kinds__rows">
          {rows.map((row) => (
            <KindRowItem key={row.kind} row={row} tone={tones[row.kind]} />
          ))}
        </ul>
      </div>
    </SectionCard>
  );
}

function GroupCard({
  title,
  wide,
  group,
}: {
  title: string;
  wide: boolean;
  group: FindingGroup;
}) {
  const label = PRIORITY_LABEL[group.priority];
  const command = group.prompt.split(' ')[0];
  return (
    <section className={clsx('census-card', wide && 'census-findings--wide')}>
      <div className="census-findings__head">
        <h2 className="census-findings__title">
          <Badge tone={TONE[group.priority]}>{label}</Badge>{' '}
          <span className="ds-visually-hidden">priority: </span>
          {group.count}
        </h2>
        <CopyPrompt
          prompt={group.prompt}
          label={`Copy ${command} prompt for all ${group.count} ${label} ${title.toLowerCase()}`}
          statusClassName="ds-visually-hidden"
        />
      </div>
      <FindingItems items={group.items} />
    </section>
  );
}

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

/** Every kind of finding under one Health card, by priority and by kind. */
export function FindingsScreen<K extends string>({
  view,
  look,
}: {
  /** `null` with nothing committed, or nothing of this measured. */
  view: FindingsView<K> | null;
  look: FindingsLook<K>;
}) {
  const { title } = look.pages;
  if (view === null) return <Unmeasured title={title} />;
  return (
    <main className="census-main">
      <Intro title={title} lead={view.lead} />
      {view.split !== null && (
        <PriorityCard split={view.split} meanings={look.meanings} />
      )}
      <KindCard rows={view.rows} tones={look.tones} />
      {view.split === null && <Text>{NO_PATHS}</Text>}
    </main>
  );
}

function KindFindings<K extends string>({
  page,
  look,
}: {
  page: KindView<K>;
  look: FindingsLook<K>;
}) {
  if (page.count === null || page.count === 0) {
    return <EmptyState className="census-empty" message="Nothing to list here." />;
  }
  if (page.split === null) return <Text>{NO_PATHS}</Text>;
  return (
    <>
      <PriorityCard split={page.split} meanings={look.meanings} />
      {page.groups.map((group) => (
        <GroupCard
          key={group.priority}
          title={page.title}
          wide={look.wide.includes(page.kind)}
          group={group}
        />
      ))}
    </>
  );
}

/**
 * The findings of one kind, highest priority first, each with the prompt that
 * addresses it. A kind with none still has its page, which says so: its address was
 * shared while it had some.
 */
export function KindScreen<K extends string>({
  view,
  kind,
  look,
}: {
  view: FindingsView<K> | null;
  kind: K;
  look: FindingsLook<K>;
}) {
  if (view === null) return <Unmeasured title={look.pages.names[kind].title} />;
  const page = view.kinds[kind];
  return (
    <main className="census-main">
      <Intro title={page.title} lead={page.lead} />
      <KindFindings page={page} look={look} />
    </main>
  );
}
