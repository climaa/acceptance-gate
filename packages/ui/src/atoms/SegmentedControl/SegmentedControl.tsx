'use client';

import { clsx } from 'clsx';
import type { ElementType } from 'react';

export interface SegmentedControlOption {
  /** The identity the caller switches on. Never shown. */
  value: string;
  /** The segment's visible text, which is also its accessible name — exactly,
   *  with nothing appended. */
  label: string;
  /**
   * Where the segment leads, when choosing it is going to a page of its own.
   * Such a segment is a link, not a button: it works before any script runs,
   * opens in a new tab, and can be copied. See `SegmentedControl` below.
   */
  href?: string;
}

export interface SegmentedControlProps {
  options: readonly SegmentedControlOption[];
  /** The selected option's `value`. A value matching no option presses nothing,
   *  which is a legitimate "not yet chosen" rather than an error to throw on. */
  value: string;
  /** Called for a segment that is a button. A strip of links needs none. */
  onChange?: (value: string) => void;
  /**
   * The element or component a link segment renders, `'a'` by default. An app
   * passes its router's link for client routing, as with `Link`'s `as`: this
   * package never imports a framework.
   */
  linkAs?: ElementType;
  /** The accessible name of the group as a whole. */
  label: string;
  /** `'toolbar'` for a consumer composing this into a mode toolbar; the default
   *  `'group'` is what a lone control should be. */
  role?: 'group' | 'toolbar';
  /** Spans its container's width, every segment an equal share of it. For a
   *  strip that stands in a form column; the default sizes to its labels. */
  fill?: boolean;
  className?: string;
}

/**
 * An exclusive choice among a handful of options, drawn as one connected strip.
 *
 * This is a **button group**, not a radio group and not a tablist: each segment
 * is a real `<button type="button">` carrying `aria-pressed`, and the container
 * is a plain `role="group"`. That is deliberate and load-bearing — the consuming
 * e2e contract finds a mode by `getByRole('button', { name, exact: true })` and
 * reads the active one off `aria-pressed="true"`, on both form factors. Moving
 * to `role="radio"`/`aria-checked` would make every one of those scenarios
 * unfindable, so this shape is not an implementation detail to tidy later.
 *
 * Every segment stays tabbable — no roving tabindex. A strip of two or three
 * modes is not long enough for arrow-key management to buy anything, and Space
 * and Enter come free from the native button.
 *
 * A segment with an `href` is the other honest shape: the choice is an address,
 * so the segment is a link to it and the selected one carries
 * `aria-current="page"`, never `aria-pressed`, which a link cannot have. Nothing
 * above changes for a segment without one, so the e2e contract stands.
 */
export function SegmentedControl({
  options,
  value,
  onChange,
  linkAs: LinkTag = 'a',
  label,
  role = 'group',
  fill = false,
  className,
}: SegmentedControlProps) {
  return (
    <div
      role={role}
      aria-label={label}
      className={clsx('ds-segmented', fill && 'ds-segmented--fill', className)}
    >
      {options.map((option) =>
        option.href === undefined ? (
          <button
            key={option.value}
            type="button"
            className="ds-segmented__segment"
            // Stated on every segment, not only the active one: "false" is what
            // makes the others announce as unpressed rather than as plain buttons.
            aria-pressed={option.value === value}
            onClick={() => onChange?.(option.value)}
          >
            {option.label}
          </button>
        ) : (
          <LinkTag
            key={option.value}
            href={option.href}
            className="ds-segmented__segment ds-segmented__segment--link"
            aria-current={option.value === value ? 'page' : undefined}
          >
            {option.label}
          </LinkTag>
        ),
      )}
    </div>
  );
}
