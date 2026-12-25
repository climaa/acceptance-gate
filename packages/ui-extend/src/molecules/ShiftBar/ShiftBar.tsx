import { clsx } from 'clsx';

import { Text } from '@gate/ui/atoms';

/** Where the axis ends. A value past it fills the bar, and two cuts say it goes on. */
export const SHIFT_BAR_END = 0.4;

export type ShiftBarBand = 'good' | 'needs-work' | 'poor' | 'removed';

export interface ShiftBarProps {
  /** A Cumulative Layout Shift, from 0. */
  value: number;
  /** What the value reads as; `removed` outlines the bar, a figure that no longer counts. */
  band: ShiftBarBand;
  /** Where the bands meet: a line across the bar at each. */
  lines: readonly number[];
  /** Where the axis ends, for a figure on another scale: milliseconds, for one. */
  end?: number;
  /** What a line's value is written as under it; the number itself by default. */
  tick?: (line: number) => string;
  /** `always`: each line carries its value at every width, where no axis names them. */
  ticks?: 'narrow' | 'always';
  className?: string;
}

/** A value's place on the axis, as a CSS percentage of the bar's box. */
export const shiftBarPlace = (value: number, end = SHIFT_BAR_END) =>
  `${+((Math.min(Math.max(value, 0), end) / end) * 100).toFixed(4)}%`;

/**
 * One layout shift against the lines where its bands meet. A picture of a figure
 * that stands beside it in words, so it is hidden from a screen reader. Under
 * 1280 px each line carries its value; from there the list that draws the bars
 * names the lines once, above them, unless `ticks` keeps the values on the bar.
 */
export function ShiftBar({
  value,
  band,
  lines,
  end = SHIFT_BAR_END,
  tick = String,
  ticks = 'narrow',
  className,
}: ShiftBarProps) {
  return (
    <div
      className={clsx(
        'ds-shift-bar',
        `ds-shift-bar--${band}`,
        ticks === 'always' && 'ds-shift-bar--ticked',
        className,
      )}
      aria-hidden="true"
    >
      {value > 0 && (
        <span
          className="ds-shift-bar__bar"
          style={{ inlineSize: shiftBarPlace(value, end) }}
        />
      )}
      <span className="ds-shift-bar__start" />
      {lines.map((line) => (
        <span
          key={line}
          className="ds-shift-bar__line"
          style={{ insetInlineStart: shiftBarPlace(line, end) }}
        >
          <Text variant="label" className="ds-shift-bar__tick">
            {tick(line)}
          </Text>
        </span>
      ))}
      {value > end && (
        <>
          <span className="ds-shift-bar__cut" />
          <span className="ds-shift-bar__cut" />
        </>
      )}
    </div>
  );
}
