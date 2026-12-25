import { clsx } from 'clsx';

import { slicePath, turnsOf } from './slices';

/**
 * A slice's colour: a data colour, `rest` for what the data colours do not name, or
 * `warning` and `danger` for a part that is itself something to fix.
 */
export type PieTone =
  'chart' | 'chart-2' | 'chart-3' | 'chart-4' | 'rest' | 'warning' | 'danger';

export interface PieSlice {
  key: string;
  value: number;
  tone: PieTone;
}

export interface PieProps {
  slices: readonly PieSlice[];
  /** `sm`: one figure among others in a card, the size of a StatePies pie. */
  size?: 'md' | 'sm';
  className?: string;
}

/**
 * One whole and its parts, clockwise from the top in the order given. With nothing
 * to count it is one solid grey circle, as a StatePies pie is.
 *
 * A figure alone, hidden from assistive technology: the caller lists the same parts
 * beside it with their names and counts, each with a `PieSwatch` of its slice, so
 * colour is never the only key.
 */
export function Pie({ slices, size = 'md', className }: PieProps) {
  return (
    <svg
      className={clsx('ds-pie', size === 'sm' && 'ds-pie--sm', className)}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      {turnsOf(slices, (slice) => slice.value).map(({ item, ...turn }) => (
        <path
          key={item.key}
          className={`ds-pie__slice ds-pie__slice--${item.tone}`}
          d={slicePath(turn)}
        />
      ))}
    </svg>
  );
}

/** A slice's colour beside its name; with no tone, the grey of a part that counts nothing. */
export function PieSwatch({ tone, className }: { tone?: PieTone; className?: string }) {
  return (
    <span
      className={clsx(
        'ds-pie-swatch',
        tone !== undefined && `ds-pie-swatch--${tone}`,
        className,
      )}
      aria-hidden="true"
    />
  );
}
