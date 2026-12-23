import { clsx } from 'clsx';
import type { ReactNode } from 'react';

import { CalloutMarker } from '../../atoms/CalloutMarker/CalloutMarker';

export interface CaptionProps {
  /** The current callout's number: the one its marker carries on the still. */
  number: number;
  /** What the current callout names, said over the lede. */
  label: ReactNode;
  /** The step's lede, under the label. */
  lede: ReactNode;
  className?: string;
}

/**
 * Playback's caption: the current callout's label over the step's lede
 * (§5.5), led by the callout's marker in its current state. The caption is a
 * polite, atomic live region, so when the player moves it on, the new label
 * and lede are announced together (§7.5: "the step announced on change"). The
 * player keeps one Caption mounted and changes its props; a region mounted
 * with its words already in it says nothing. The marker is hidden from
 * assistive tech: the label says what it points at.
 */
export function Caption({ number, label, lede, className }: CaptionProps) {
  return (
    <div aria-atomic="true" aria-live="polite" className={clsx('ds-caption', className)}>
      <p className="ds-caption__line">
        <span aria-hidden="true" className="ds-caption__marker">
          <CalloutMarker current number={number} />
        </span>
        <span className="ds-caption__label">{label}</span>
      </p>
      <p className="ds-caption__lede">{lede}</p>
    </div>
  );
}
