import { clsx } from 'clsx';
import type { ReactNode } from 'react';

import { CalloutMarker } from '../../atoms/CalloutMarker/CalloutMarker';

export interface CalloutListProps {
  /**
   * What each callout names, in the still's order. A callout's number is its
   * place in this list, from 1, the same number its marker carries on the still.
   */
  callouts: readonly ReactNode[];
  /** The number of the callout being read: its item is marked and its marker ringed. */
  current?: number;
  className?: string;
}

/**
 * The callouts of a still as a numbered list under it: the still's accessible
 * equivalent, so what the markers point at is also said in words. Each item
 * leads with the same `CalloutMarker` the still shows. The marker is hidden
 * from assistive tech, which hears the list's own numbering instead, so the
 * number is said once; the current item carries `aria-current="step"`.
 */
export function CalloutList({ callouts, current, className }: CalloutListProps) {
  return (
    // `role="list"`: `list-style: none` drops the list's semantics in WebKit.
    <ol className={clsx('ds-callout-list', className)} role="list">
      {callouts.map((callout, index) => {
        const number = index + 1;
        const isCurrent = number === current;
        return (
          <li
            aria-current={isCurrent ? 'step' : undefined}
            className="ds-callout-list__item"
            key={number}
          >
            <span aria-hidden="true" className="ds-callout-list__marker">
              <CalloutMarker current={isCurrent} number={number} />
            </span>
            <span className="ds-callout-list__label">{callout}</span>
          </li>
        );
      })}
    </ol>
  );
}
