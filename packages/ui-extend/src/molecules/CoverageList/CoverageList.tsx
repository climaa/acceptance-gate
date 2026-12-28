import { clsx } from 'clsx';
import type { ReactNode } from 'react';

import { Badge } from '@gate/ui/atoms';
import { Meter, type MeterHue } from '../../atoms/Meter/Meter';
import { deltaTone, formatDelta } from '../SparkStat/SparkStat';

/** Census's four dimensions, each drawn in its own chart hue. */
export type CoverageDimension = 'code' | 'visual' | 'acceptance' | 'health';

export interface CoverageRow {
  dimension: CoverageDimension;
  name: string;
  /** What the figure counts: `37 of 49 with story · tile · baseline`. */
  detail?: ReactNode;
  /** 0–100: the share of the repository the dimension covers. */
  value: number;
  /** The change over the window, in percentage points. None until there is history. */
  delta?: number;
}

export interface CoverageListProps {
  title: string;
  description?: ReactNode;
  rows: CoverageRow[];
  /** The window every delta spans, as read after it: `30 d`. */
  window?: string;
  /** The dimension drawn on its band: the one another chart or table is showing. */
  active?: CoverageDimension | null;
  /**
   * Called with a row's dimension when the pointer or focus enters it, and with
   * `null` when it leaves. Given, each row takes a tab stop, so a keyboard reaches
   * the same link a pointer does.
   */
  onActiveChange?: (dimension: CoverageDimension | null) => void;
  className?: string;
}

const HUES: Record<CoverageDimension, MeterHue> = {
  code: 'chart',
  visual: 'chart-2',
  acceptance: 'chart-3',
  health: 'chart-4',
};

export function dimensionHue(dimension: CoverageDimension): MeterHue {
  return HUES[dimension];
}

/** A whole percent. `100%` says nothing is left, so 99.5 and over reads `99%`. */
export function formatCoverage(value: number): string {
  if (value >= 100) return '100%';
  return `${Math.min(99, Math.round(Math.max(0, value)))}%`;
}

export function formatPointsDelta(delta: number, window?: string): string {
  const points = `${formatDelta(delta)} pts`;
  return window ? `${points} · ${window}` : points;
}

/**
 * The handlers that report a row's dimension as active, and its tab stop. None
 * without a listener: a row nothing is linked to is not a control.
 */
function linkHandlers(
  dimension: CoverageDimension,
  onActiveChange: CoverageListProps['onActiveChange'],
) {
  if (!onActiveChange) return {};
  const enter = () => onActiveChange(dimension);
  const leave = () => onActiveChange(null);
  return {
    tabIndex: 0,
    onPointerEnter: enter,
    onPointerLeave: leave,
    onFocus: enter,
    onBlur: leave,
  };
}

/** The repository's coverage, one Meter row per dimension. */
export function CoverageList({
  title,
  description,
  rows,
  window,
  active = null,
  onActiveChange,
  className,
}: CoverageListProps) {
  return (
    <section className={clsx('ds-coverage-list', className)}>
      <header className="ds-coverage-list__heading">
        <p className="ds-coverage-list__title">{title}</p>
        {description !== undefined && (
          <p className="ds-coverage-list__description">{description}</p>
        )}
      </header>
      <ul className="ds-coverage-list__rows">
        {rows.map((row) => {
          const hue = dimensionHue(row.dimension);
          return (
            <li
              key={row.dimension}
              className="ds-coverage-list__row"
              data-active={row.dimension === active || undefined}
              {...linkHandlers(row.dimension, onActiveChange)}
            >
              <div className="ds-coverage-list__name">
                <p className="ds-coverage-list__dimension">
                  <span
                    aria-hidden="true"
                    className={`ds-coverage-list__key ds-coverage-list__key--${hue}`}
                  />
                  {row.name}
                </p>
                {row.detail !== undefined && (
                  <p className="ds-coverage-list__detail">{row.detail}</p>
                )}
              </div>
              <Meter label={`${row.name} coverage`} value={row.value} hue={hue} />
              <p className="ds-coverage-list__figure">
                <span className="ds-coverage-list__value">
                  {formatCoverage(row.value)}
                </span>
                {row.delta !== undefined && (
                  <Badge
                    tone={deltaTone(row.delta, 'up')}
                    className="ds-coverage-list__delta"
                  >
                    {formatPointsDelta(row.delta, window)}
                  </Badge>
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
