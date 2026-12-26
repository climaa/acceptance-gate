import { Badge, EmptyState, Link, Text } from '@gate/ui';
import { SHIFT_BAR_END, ShiftBar, shiftBarPlace } from '@gate/ui-extend';
import { clsx } from 'clsx';
import { type AriaAttributes, type ReactNode, useId } from 'react';

import { GOOD, NEEDS_WORK, PAINT_GOOD, PAINT_NEEDS_WORK } from '@/lib/layout-shift.ts';
import type {
  LayoutShiftView,
  MayShiftLine,
  MayShiftView,
  PaintRow,
  ShiftFigures,
  ShiftReadings,
  ShiftRow,
} from '@/lib/layout-shift-view.ts';
import { WORKSPACE_SECTION } from '@/lib/workspace-sections.ts';
import { Breakable } from './Breakable';
import { CopyPrompt } from './CopyPrompt';
import { Folded } from './Folded';
import { SectionCard } from './SectionCard';

const LINES = [GOOD, NEEDS_WORK] as const;
const PAINT_LINES = [PAINT_GOOD, PAINT_NEEDS_WORK] as const;
/** Where the paint's axis ends: half as far again as its second line, as the shift's does. */
const PAINT_END = 6000;
const inSeconds = (ms: number) => `${ms / 1000} s`;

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

/** A figure on its worse viewport, the other viewport's, and what they read as. */
function Figures({
  data,
  badges,
}: {
  data: Pick<ShiftFigures, 'text' | 'viewport' | 'other' | 'otherOver'> & {
    band: string;
  };
} & Pick<ShiftRow, 'badges'>) {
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

/** One of a route's two figures on a Web vitals card: what it is, its bar, its words. */
function Metric({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="census-shift__metric">
      <Mono className="census-shift__metric-name">{name}</Mono>
      {children}
    </div>
  );
}

function PaintMetric({ paint }: { paint: PaintRow }) {
  const { figures, badge } = paint;
  return (
    <Metric name="LCP · largest paint, clean load">
      <ShiftBar
        className="census-shift__bar"
        value={figures?.value ?? 0}
        band={figures?.band ?? 'good'}
        lines={PAINT_LINES}
        end={PAINT_END}
        tick={inSeconds}
        ticks="always"
      />
      {figures ? (
        <Figures data={figures} badges={[badge]} />
      ) : (
        <div className="census-shift__figures">
          <Badges badges={[badge]} />
        </div>
      )}
    </Metric>
  );
}

/** A selector's short form, and a button that copies the whole. */
function Selector({
  prefix,
  selector,
  label,
}: {
  prefix: string;
  selector: { short: string; full: string };
  label: string;
}) {
  return (
    <div className="census-shift__moved">
      <Mono className="census-shift__muted">
        {prefix}: <Breakable as="selector" text={selector.short} />
      </Mono>
      <CopyPrompt
        prompt={selector.full}
        label={label}
        copies="selector"
        statusClassName="ds-visually-hidden"
      />
    </div>
  );
}

function GapLink({ href, route, text }: { href: string; route: string; text: string }) {
  return (
    <Link href={href} className="census-jump">
      {text}
      <span className="ds-visually-hidden">: {route}</span>
    </Link>
  );
}

function Notes({ row }: { row: ShiftRow }) {
  const { paint, route } = row;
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
        <Selector
          prefix="moved"
          selector={row.moved}
          label={`Copy the selector of what moved on ${route}`}
        />
      )}
      {paint?.note !== undefined && <Text variant="body-sm">{paint.note}</Text>}
      {paint?.largest !== undefined && (
        <Selector
          prefix="largest"
          selector={paint.largest}
          label={`Copy the selector of the largest element on ${route}`}
        />
      )}
      {row.gapHref !== undefined && (
        <GapLink
          href={row.gapHref}
          route={route}
          text={paint ? 'See its layout shift gap' : 'See its gap'}
        />
      )}
      {paint?.gapHref !== undefined && (
        <GapLink href={paint.gapHref} route={route} text="See its LCP gap" />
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

/** A route's layout shift: its bar and its words, when a side has a figure. */
function ShiftMetric({ row, ticked }: { row: ShiftRow; ticked?: boolean }) {
  if (!row.figures) return null;
  return (
    <>
      <ShiftBar
        className="census-shift__bar"
        value={row.figures.value}
        band={row.figures.band}
        lines={LINES}
        {...(ticked && { ticks: 'always' as const })}
      />
      <Figures data={row.figures} badges={row.badges} />
    </>
  );
}

/** Both figures of a route, each under its name; the shift's left out when it has none. */
function Metrics({ row, paint }: { row: ShiftRow; paint: PaintRow }) {
  return (
    <div className="census-shift__metrics">
      {row.figures && (
        <Metric name="CLS · layout shift, responses late">
          <ShiftMetric row={row} ticked />
        </Metric>
      )}
      <PaintMetric paint={paint} />
    </div>
  );
}

function Rows({ rows, label }: { rows: readonly ShiftRow[]; label: string }) {
  return (
    <ul role="list" className="census-shift__rows" aria-label={label}>
      {rows.map((row) => (
        <li key={row.route} className="census-shift__row">
          <Route row={row} />
          {row.paint ? (
            <Metrics row={row} paint={row.paint} />
          ) : (
            <ShiftMetric row={row} />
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
      {data.paintBands !== undefined && (
        <Mono className="census-shift__muted">{data.paintBands}</Mono>
      )}
      <Mono className="census-shift__muted">{data.source}</Mono>
    </>
  );
}

function MeasuredRoutes({ data }: { data: Measured }) {
  return (
    <>
      {data.rows.length > 0 && (
        <div>
          {data.paintBands === undefined && <Axis />}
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
 * a route, and under them the code that may move it. With the largest paints read
 * it is Web vitals: two bars a route, each under its name. A Server Component: only its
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
      className={clsx(
        'census-shift',
        readings?.state === 'measured' &&
          readings.paintBands !== undefined &&
          'census-shift--vitals',
      )}
    >
      {readings && <Readings data={readings} />}
      {mayShift && <MayShift data={mayShift} />}
    </SectionCard>
  );
}
