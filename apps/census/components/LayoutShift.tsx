import {
  Badge,
  EmptyState,
  Link,
  SHIFT_BAR_END,
  ShiftBar,
  shiftBarPlace,
  Text,
} from '@gate/ui';
import { type AriaAttributes, type ReactNode, useId } from 'react';

import { GOOD, NEEDS_WORK } from '@/lib/layout-shift.ts';
import type {
  Fold,
  LayoutShiftView,
  MayShiftLine,
  MayShiftView,
  ShiftFigures,
  ShiftReadings,
  ShiftRow,
} from '@/lib/layout-shift-view.ts';
import { WORKSPACE_SECTION } from '@/lib/workspace-sections.ts';
import { CopyPrompt } from './CopyPrompt';
import { SectionCard } from './SectionCard';

const LINES = [GOOD, NEEDS_WORK] as const;

/** Where each kind of name may take a new line: after a slash; or between a selector's parts. */
const BREAKS = { path: /(?<=\/)/, selector: /(?<=[>.])|(?=__)/ };

/** A name with no spaces, each of its parts whole on a line until one is longer than the line. */
function Breakable({ text, as = 'path' }: { text: string; as?: keyof typeof BREAKS }) {
  return text.split(BREAKS[as]).map((part, i) => (
    <span key={i} className="census-shift__part">
      {part}
    </span>
  ));
}

const Mono = ({ children, className }: { children: ReactNode; className?: string }) => (
  <Text variant="label" as="p" className={className}>
    {children}
  </Text>
);

/** The lines' values over the bars, once, where the rows are side by side. */
function Axis() {
  return (
    <div className="census-shift__axis" aria-hidden="true">
      <div>
        <Text variant="label">0</Text>
        <Text variant="label" style={{ insetInlineStart: shiftBarPlace(GOOD) }}>
          &gt;{GOOD} needs work
        </Text>
        <Text variant="label" style={{ insetInlineStart: shiftBarPlace(NEEDS_WORK) }}>
          &gt;{NEEDS_WORK} poor
        </Text>
        <Text variant="label" className="census-shift__axis-end">
          {SHIFT_BAR_END}+
        </Text>
      </div>
    </div>
  );
}

function Badges({ badges }: Pick<ShiftRow, 'badges'>) {
  if (badges.length === 0) return null;
  return (
    <div className="census-shift__badges">
      {badges.map(({ label, tone }) => (
        <Badge key={label} tone={tone}>
          {label}
        </Badge>
      ))}
    </div>
  );
}

function Figures({ data, badges }: { data: ShiftFigures } & Pick<ShiftRow, 'badges'>) {
  return (
    <div className="census-shift__figures" data-band={data.band}>
      <div className="census-shift__values">
        <Mono className="census-shift__worse">
          <strong>{data.text}</strong> {data.viewport}
        </Mono>
        <Mono
          className={data.otherOver ? 'census-shift__other--over' : 'census-shift__muted'}
        >
          {data.other}
        </Mono>
      </div>
      <Badges badges={badges} />
    </div>
  );
}

function Notes({ row }: { row: ShiftRow }) {
  return (
    <div className="census-shift__notes">
      {row.url !== undefined && (
        <Mono className="census-shift__muted">
          <Breakable text={row.url} />
        </Mono>
      )}
      <Text variant="body-sm">{row.state}</Text>
      {row.more !== undefined && <Text variant="body-sm">{row.more}</Text>}
      {row.worked !== undefined && <Text variant="body-sm">{row.worked}</Text>}
      {row.moved !== undefined && (
        <div className="census-shift__moved">
          <Mono className="census-shift__muted">
            moved: <Breakable as="selector" text={row.moved.short} />
          </Mono>
          <CopyPrompt
            app={row.route}
            prompt={row.moved.full}
            label={`Copy the selector of what moved on ${row.route}`}
            copies="selector"
            statusClassName="ds-visually-hidden"
          />
        </div>
      )}
      {row.gapHref !== undefined && (
        <Link href={row.gapHref} className="census-jump">
          See its gap<span className="ds-visually-hidden">: {row.route}</span>
        </Link>
      )}
    </div>
  );
}

function Route({ row }: { row: ShiftRow }) {
  return (
    <Text as="p" variant="code" className="census-shift__route">
      <Breakable text={row.route} />
    </Text>
  );
}

function Rows({ rows, label }: { rows: readonly ShiftRow[]; label: string }) {
  return (
    <ul role="list" className="census-shift__rows" aria-label={label}>
      {rows.map((row) => (
        <li key={row.route} className="census-shift__row">
          <Route row={row} />
          {row.figures && (
            <>
              <ShiftBar
                className="census-shift__bar"
                value={row.figures.value}
                band={row.figures.band}
                lines={LINES}
              />
              <Figures data={row.figures} badges={row.badges} />
            </>
          )}
          <Notes row={row} />
        </li>
      ))}
    </ul>
  );
}

/** The routes that have no figure to draw: the name, and why. */
function Unread({ data }: { data: { heading: string; rows: readonly ShiftRow[] } }) {
  const id = useId();
  return (
    <div className="census-shift__unread">
      <h3 id={id} className="census-subtitle-caps">
        {data.heading}
      </h3>
      <ul role="list" aria-labelledby={id}>
        {data.rows.map((row) => (
          <li key={row.route}>
            <Route row={row} />
            <Badges badges={row.badges} />
            <Notes row={row} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A native fold: its control stays where it was pressed, and keeps the focus. */
function Folded<Row>({
  fold,
  children,
}: {
  fold: Fold<Row> | null;
  children: (rows: readonly Row[]) => ReactNode;
}) {
  if (fold === null) return null;
  return (
    <details className="census-shift__fold">
      <summary className="ds-btn ds-btn--secondary ds-btn--sm">
        <span className="census-shift__show">{fold.show}</span>
        <span className="census-shift__hide">{fold.hide}</span>
      </summary>
      {children(fold.rows)}
    </details>
  );
}

type Measured = Extract<ShiftReadings, { state: 'measured' }>;

function Details({ data }: { data: Measured }) {
  return (
    <>
      <ul role="list" className="census-shift__counts" aria-label="Routes">
        {data.counts.map(({ label, tone }) => (
          <li key={label}>
            <Badge tone={tone}>{label}</Badge>
          </li>
        ))}
      </ul>
      <Mono className="census-shift__muted">{data.bands}</Mono>
      <Mono className="census-shift__muted">{data.source}</Mono>
    </>
  );
}

function MeasuredRoutes({ data }: { data: Measured }) {
  return (
    <>
      {data.rows.length > 0 && (
        <div>
          <Axis />
          <Rows rows={data.rows} label="Measured routes" />
        </div>
      )}
      <Folded fold={data.folded}>
        {(rows) => <Rows rows={rows} label="More measured routes" />}
      </Folded>
      {data.notMeasured && <Unread data={data.notMeasured} />}
      {data.unmatched && (
        <div className="census-shift__muted census-shift__unmatched">
          <Text variant="body-sm">{data.unmatched.text}</Text>
          {data.unmatched.lines.length > 0 && (
            <ul role="list">
              {data.unmatched.lines.map((line) => (
                <Text key={line} as="li" variant="body-sm">
                  {line}
                </Text>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

function Readings({ data }: { data: ShiftReadings }) {
  if (data.state === 'measured') return <MeasuredRoutes data={data} />;
  return (
    <>
      <EmptyState
        className="census-empty"
        message={
          <>
            <strong className="census-empty__title">{data.title}</strong>
            <span>{data.reason}</span>
          </>
        }
      />
      {data.notConfirmed && <Unread data={data.notConfirmed} />}
    </>
  );
}

function Places({
  rows,
  ...name
}: { rows: readonly MayShiftLine[] } & Pick<
  AriaAttributes,
  'aria-label' | 'aria-labelledby'
>) {
  return (
    <ul role="list" className="census-shift__places" {...name}>
      {rows.map((row) => (
        <li key={row.id}>
          <CopyPrompt
            app={row.place}
            prompt={row.prompt}
            label={row.label}
            statusClassName="ds-visually-hidden"
          />
          <div>
            <Mono>
              <Breakable text={row.place} />
            </Mono>
            <Text variant="body-sm" className="census-shift__muted">
              {row.cause}
            </Text>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The code that may shift the page: a risk read in the source, beside what was measured. */
function MayShift({ data }: { data: MayShiftView }) {
  const id = useId();
  return (
    <div className="census-shift__panel">
      <div className="census-shift__panel-head">
        <h3 id={id} className="census-subtitle-caps">
          {data.heading}
        </h3>
        <Text variant="body-sm" className="census-shift__muted">
          {data.caption}
        </Text>
      </div>
      <Places rows={data.rows} aria-labelledby={id} />
      <Folded fold={data.folded}>
        {(rows) => <Places rows={rows} aria-label="More places that may shift" />}
      </Folded>
    </div>
  );
}

/**
 * How far each of an app's routes moves while its responses arrive late, one bar
 * a route, and under them the code that may move it. A Server Component: only its
 * copy buttons run in the browser.
 */
export function LayoutShift({ view }: { view: LayoutShiftView }) {
  const { readings, mayShift } = view;
  return (
    <SectionCard
      title={view.title}
      titleId={WORKSPACE_SECTION.shift.id}
      description={view.caption}
      details={readings?.state === 'measured' && <Details data={readings} />}
      className="census-shift"
    >
      {readings && <Readings data={readings} />}
      {mayShift && <MayShift data={mayShift} />}
    </SectionCard>
  );
}
