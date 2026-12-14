import { clsx } from 'clsx';
import type { ReactNode } from 'react';

import { Link } from '../../atoms/Link/Link';
import { CalloutList } from '../../molecules/CalloutList/CalloutList';
import { Card } from '../../molecules/Card/Card';
import {
  StepList,
  type StepListItem,
  type StepRange,
} from '../../molecules/StepList/StepList';
import type { StillBox, StillSize } from '../../molecules/StillFigure/crop';
import { type Still, StillFigure } from '../../molecules/StillFigure/StillFigure';

/** One place a still points at: what it is called, and where it sits on the still. */
export interface TourStepCallout {
  label: ReactNode;
  /** The measured box of the element it names, in the still's own pixels. */
  box: StillBox;
}

export interface TourStepProps {
  /** The tour step's place in its tour, from 1. Drawn before the title. */
  number: number;
  title: string;
  lede: ReactNode;
  still: Still;
  /** In the still's order: a callout's number is its place here, from 1. */
  callouts: readonly TourStepCallout[];
  /** The number of the callout being read: ringed on the still and in the list. */
  current?: number;
  /** The acceptance scenario that checks what the step shows, by name. */
  scenario: string;
  /** That scenario's steps. */
  steps: StepListItem[];
  /** The run of the scenario's steps this tour step shows. */
  range?: StepRange;
  /**
   * The checked block's label, worded for the page's language from the
   * scenario's name, which it keeps as written. Defaults to English.
   */
  checkedBy?: (scenario: string) => string;
  /** Folds the checked block to its label: a disclosure the reader opens. */
  folded?: boolean;
  /** Where the live link goes in the product. Absent when the step has no path. */
  href?: string;
  /** The live link's words. */
  action?: string;
  /**
   * A phone's window, in CSS px. Given, the still is also cut to it round its
   * callouts, and the stylesheet shows that cut below the phone breakpoint.
   */
  crop?: StillSize;
  /**
   * A page that opens on one tour shows its steps under the `<h1>`; one that
   * nests a tour under an `<h2>` needs `'h3'`. The level is structure; the look stays.
   */
  headingLevel?: 'h2' | 'h3';
  className?: string;
}

const checkedInEnglish = (scenario: string) => `Checked at merge by “${scenario}”`;

/** lucide `chevron-right`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev */
function ChevronGlyph() {
  return (
    <svg
      aria-hidden="true"
      className="ds-tour-step__chevron"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

/**
 * The checked block: the acceptance scenario standing behind the step, by name
 * and with its steps. The label stays inside the step's `<li>` in either form,
 * because the acceptance suite finds a tour step by it. Folded, it is a native
 * `<details>`, so Enter and Space open it with no script.
 */
function CheckedBlock({
  scenario,
  steps,
  range,
  folded,
  checkedBy,
}: Pick<TourStepProps, 'scenario' | 'steps' | 'range' | 'folded'> &
  Required<Pick<TourStepProps, 'checkedBy'>>) {
  const label = checkedBy(scenario);
  const list = <StepList range={range} steps={steps} />;

  if (folded) {
    return (
      <details className="ds-tour-step__checked ds-tour-step__checked--folded">
        <summary className="ds-tour-step__summary">
          <ChevronGlyph />
          <span className="ds-tour-step__label">{label}</span>
        </summary>
        {list}
      </details>
    );
  }

  return (
    <div className="ds-tour-step__checked">
      <span className="ds-tour-step__label">{label}</span>
      {list}
    </div>
  );
}

/**
 * One tour step read in full, as the list item of its tour: title, lede, the
 * still with its numbered callouts, those callouts as a list, the checked block
 * and the live link into the product. Nothing here plays: playback is the
 * Player's, and this is the same step read.
 */
export function TourStep({
  number,
  title,
  lede,
  still,
  callouts,
  current,
  scenario,
  steps,
  range,
  folded = false,
  checkedBy = checkedInEnglish,
  href,
  action,
  crop,
  headingLevel: Heading = 'h2',
  className,
}: TourStepProps) {
  const boxes = callouts.map((callout) => callout.box);

  return (
    <li className={clsx('ds-tour-step', className)}>
      <Card className="ds-tour-step__card">
        <Heading className="ds-tour-step__title">
          {/* The tour's `<ol>` says the number; this is the drawing of it. */}
          <span aria-hidden="true" className="ds-tour-step__number">
            {number}.
          </span>{' '}
          {title}
        </Heading>

        <p className="ds-tour-step__lede">{lede}</p>

        <StillFigure
          callouts={boxes}
          className={clsx(crop && 'ds-tour-step__still--wide')}
          current={current}
          still={still}
        />
        {crop && (
          <StillFigure
            callouts={boxes}
            className="ds-tour-step__still--phone"
            crop={crop}
            current={current}
            still={still}
          />
        )}

        <CalloutList
          callouts={callouts.map((callout) => callout.label)}
          current={current}
        />

        <CheckedBlock
          checkedBy={checkedBy}
          folded={folded}
          range={range}
          scenario={scenario}
          steps={steps}
        />

        {href && (
          <Link className="ds-tour-step__action" href={href}>
            {action}
          </Link>
        )}
      </Card>
    </li>
  );
}
