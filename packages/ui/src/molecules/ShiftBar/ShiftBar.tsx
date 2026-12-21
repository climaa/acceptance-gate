import { clsx } from 'clsx';

import { Text } from '../../atoms/Text/Text';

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
  className?: string;
}

/** A value's place on the axis, as a CSS percentage of the bar's box. */
export const shiftBarPlace = (value: number) =>
  `${+((Math.min(Math.max(value, 0), SHIFT_BAR_END) / SHIFT_BAR_END) * 100).toFixed(4)}%`;

/**
 * One layout shift against the lines where its bands meet. A picture of a figure
 * that stands beside it in words, so it is hidden from a screen reader. Under
 * 1280 px each line carries its value; from there the list that draws the bars
 * names the lines once, above them.
 */
export function ShiftBar({ value, band, lines, className }: ShiftBarProps) {
  return (
    <div
      className={clsx('ds-shift-bar', `ds-shift-bar--${band}`, className)}
      aria-hidden="true"
    >
      {value > 0 && (
        <span
          className="ds-shift-bar__bar"
          style={{ inlineSize: shiftBarPlace(value) }}
        />
      )}
      <span className="ds-shift-bar__start" />
      {lines.map((line) => (
        <span
          key={line}
          className="ds-shift-bar__line"
          style={{ insetInlineStart: shiftBarPlace(line) }}
        >
          <Text variant="label" className="ds-shift-bar__tick">
            {line}
          </Text>
        </span>
      ))}
      {value > SHIFT_BAR_END && (
        <>
          <span className="ds-shift-bar__cut" />
          <span className="ds-shift-bar__cut" />
        </>
      )}
    </div>
  );
}
