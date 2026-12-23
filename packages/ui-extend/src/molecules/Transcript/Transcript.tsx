import { clsx } from 'clsx';
import { useId, type ReactNode } from 'react';

export interface TranscriptStep {
  /** The tour step's title. */
  title: ReactNode;
  /** The tour step's lede, beside its title. */
  lede: ReactNode;
}

export interface TranscriptProps {
  /** The tour's steps, in order. A step's number is its place here, from 1. */
  steps: readonly TranscriptStep[];
  /** The number of the step being played: its item is marked. */
  current?: number;
  /** The heading that names the transcript. */
  heading?: ReactNode;
  headingLevel?: 'h2' | 'h3';
  className?: string;
}

/**
 * The transcript under the player: the tour's steps' titles and ledes (§5.5),
 * one row per tour step, the one being played marked with
 * `aria-current="step"` and an accent band. The drawn "1." is hidden from
 * assistive tech, which hears the list's own numbering, so the number is said
 * once.
 */
export function Transcript({
  steps,
  current,
  heading = 'Transcript',
  headingLevel: Heading = 'h2',
  className,
}: TranscriptProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={clsx('ds-transcript', className)}>
      <Heading className="ds-transcript__heading" id={headingId}>
        {heading}
      </Heading>
      {/* `role="list"`: `list-style: none` drops the list's semantics in WebKit. */}
      <ol className="ds-transcript__list" role="list">
        {steps.map((step, index) => {
          const number = index + 1;
          return (
            <li
              aria-current={number === current ? 'step' : undefined}
              className="ds-transcript__step"
              key={number}
            >
              <span className="ds-transcript__title">
                <span aria-hidden="true">{`${number}.`}</span> {step.title}
              </span>
              <span className="ds-transcript__lede">{step.lede}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
