import { clsx } from 'clsx';

export interface CalloutMarkerProps {
  /** The number the still's callout list gives the place this marker points at. */
  number: number;
  /**
   * The one being read. Drawn as a wider ring in the focus colour, and told to
   * assistive tech as `aria-current="step"`, so the state never rests on
   * colour alone.
   */
  current?: boolean;
  className?: string;
}

/**
 * A numbered circle placed over a still, at the place a tour step points at.
 * The number is text, never drawn into an image, so it is read and found as
 * text. Static: nothing about it moves on mount.
 */
export function CalloutMarker({
  number,
  current = false,
  className,
}: CalloutMarkerProps) {
  return (
    <span
      aria-current={current ? 'step' : undefined}
      className={clsx(
        'ds-callout-marker',
        current && 'ds-callout-marker--current',
        className,
      )}
    >
      {number}
    </span>
  );
}
