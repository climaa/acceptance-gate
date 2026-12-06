import { clsx } from 'clsx';
import type { CSSProperties } from 'react';
import type { MeterHue } from '../../atoms/Meter/Meter';
import { dimensionHue, type CoverageDimension } from '../CoverageList/CoverageList';

export interface Gap {
  dimension: CoverageDimension;
  /** The column's name under its pill, short enough to fit: `accept.`. */
  label: string;
  count: number;
}

export interface GapPillsProps {
  gaps: Gap[];
  /** What the chart counts, read before the figures. */
  label?: string;
  /** The dimension whose column is drawn on its band. */
  active?: CoverageDimension | null;
  /**
   * Called with a column's dimension when the pointer enters it, and with `null`
   * when it leaves. Pointer only: the chart is one image to assistive tech, so its
   * columns take no focus, and a keyboard reaches the same link through the
   * coverage rows and the table rows it is linked to.
   */
  onActiveChange?: (dimension: CoverageDimension | null) => void;
  className?: string;
}

/**
 * The plot as the board draws it, in CSS px: the axis labels take the left
 * 28, four columns share the 236 after them, and the pills stand on y 176
 * with the top gridline at y 16.
 */
const PLOT = { left: 28, width: 236, top: 16, base: 176 };
const PILL_WIDTH = 10;
const STEPS = 3;

export interface GapPill {
  /** The column's centre. */
  x: number;
  /** Where the pill starts and how tall it is, on the board's 200px plot. */
  y: number;
  height: number;
  /** The count as a share of the axis, 0–1: what the CSS scales to any plot height. */
  share: number;
}

export interface GapTick {
  value: number;
  /** The gridline's place on the board's 200px plot. */
  y: number;
  /** The value as a share of the axis, 0–1. */
  share: number;
}

export function sortByCount<T extends { count: number }>(gaps: T[]): T[] {
  return [...gaps].sort((a, b) => b.count - a.count);
}

/** The gridline values: three whole, equal steps up to the largest count. */
export function gapAxis(counts: number[]): number[] {
  const step = Math.max(1, Math.ceil(Math.max(0, ...counts) / STEPS));
  return Array.from({ length: STEPS + 1 }, (_, i) => i * step);
}

/**
 * Each count as a pill standing on the baseline, one column each. A zero is
 * still drawn, as a dot as wide as a pill, so the column never reads as missing.
 */
export function gapPillLayout(counts: number[]) {
  const ticks = gapAxis(counts);
  const max = ticks.at(-1) ?? 1;
  const span = PLOT.base - PLOT.top;
  const column = PLOT.width / Math.max(1, counts.length);
  const toY = (value: number) => PLOT.base - (span * value) / max;

  return {
    ticks: ticks.map((value): GapTick => ({ value, y: toY(value), share: value / max })),
    pills: counts.map((count, i): GapPill => {
      const height = Math.max(PILL_WIDTH, (span * count) / max);
      return {
        x: PLOT.left + column * (i + 0.5),
        y: PLOT.base - height,
        height,
        share: count / max,
      };
    }),
  };
}

const px = (n: number) => `${n}px`;

/** A mark's share of the axis, for the CSS to place it at the plot's height. */
const share = (n: number) => ({ '--share': n }) as CSSProperties;

/** The gap count per dimension, as pills in the dimensions' hues, largest first. */
export function GapPills({
  gaps,
  label = 'Gaps per dimension',
  active = null,
  onActiveChange,
  className,
}: GapPillsProps) {
  const sorted = sortByCount(gaps);
  const { ticks, pills } = gapPillLayout(sorted.map((gap) => gap.count));
  const summary = sorted.map((gap) => `${gap.label} ${gap.count}`).join(', ');

  return (
    <div
      role="img"
      aria-label={`${label}: ${summary}`}
      className={clsx('ds-gap-pills', className)}
    >
      {ticks.map((tick) => (
        <span key={`grid-${tick.value}`}>
          <span className="ds-gap-pills__grid" style={share(tick.share)} />
          <span className="ds-gap-pills__tick" style={share(tick.share)}>
            {tick.value}
          </span>
        </span>
      ))}
      {sorted.map((gap, i) => {
        const pill = pills[i] as GapPill;
        const hue: MeterHue = dimensionHue(gap.dimension);
        return (
          <span key={gap.dimension}>
            <span
              className="ds-gap-pills__band"
              data-active={gap.dimension === active || undefined}
              style={{ left: px(pill.x) }}
              onPointerEnter={onActiveChange && (() => onActiveChange(gap.dimension))}
              onPointerLeave={onActiveChange && (() => onActiveChange(null))}
            />
            <span
              className={`ds-gap-pills__pill ds-gap-pills__pill--${hue}`}
              style={{ ...share(pill.share), left: px(pill.x) }}
            />
            <span
              className="ds-gap-pills__count"
              style={{ ...share(pill.share), left: px(pill.x) }}
            >
              {gap.count}
            </span>
            <span className="ds-gap-pills__label" style={{ left: px(pill.x) }}>
              {gap.label}
            </span>
          </span>
        );
      })}
    </div>
  );
}
