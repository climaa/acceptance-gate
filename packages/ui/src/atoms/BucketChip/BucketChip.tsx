'use client';

import { clsx } from 'clsx';

/**
 * The five looks a bucket count can take. Deliberately *not* bucket names: the
 * bucket vocabulary (`changed`, `added`, `unchanged`, …) belongs to whatever
 * reads a report, and a design-system atom that knew it would have to be edited
 * every time the differ grew a category.
 *
 * `a11y` is exclusive — its surface/foreground pairing is shared with no other
 * tone, because an accessibility failure is a different kind of finding from a
 * pixel diff and must never be able to borrow its look.
 */
export type BucketChipTone = 'danger' | 'accent' | 'neutral' | 'muted' | 'a11y';

export interface BucketChipProps {
  /** No default: there is no neutral answer to "which bucket is this". */
  tone: BucketChipTone;
  /** The visible label, and the start of the accessible name (`<label> <count>`). */
  label: string;
  count: number;
  /** Reflected into `aria-pressed`, for filter use. Omit for a chip that only
   *  reports — `aria-pressed="false"` announces a toggle that does not exist. */
  pressed?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * A count chip: one bucket of a comparison, as a button.
 *
 * The accessible name is the visible text, `label` then the count: `changed 17`.
 * WCAG 2.5.3 (Label in Name; axe `label-content-name-mismatch`, a default rule
 * since axe-core 4.14) requires the visible text to be part of the name, so an
 * `aria-label` of `label` alone, with the count as a description, is a
 * violation. Surfaces that filter by bucket match the name from its start up to
 * the space (`/^changed /`), so `changed` still never matches `unchanged`.
 *
 * A button whether or not it filters. The board draws one row of chips, all
 * identical; making the non-interactive ones a `<span>` would change their
 * height and baseline for a distinction the reader is not being asked to make.
 */
export function BucketChip({
  tone,
  label,
  count,
  pressed,
  onClick,
  className,
}: BucketChipProps) {
  return (
    <button
      type="button"
      className={clsx('ds-bucket-chip', `ds-bucket-chip--${tone}`, className)}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {/* The space is a text node of its own: it separates the two words in the
          accessible name, and a flex container does not render it. */}
      <span className="ds-bucket-chip__label">{label}</span>{' '}
      <span className="ds-bucket-chip__count">{count}</span>
    </button>
  );
}
