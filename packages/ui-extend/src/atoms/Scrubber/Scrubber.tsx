import { clsx } from 'clsx';

export interface ScrubberProps {
  /** How many tour steps the tour has: one segment each. */
  steps: number;
  /** The tour step playing, 1-based as the tour numbers its steps. */
  current: number;
  /**
   * How far through the current step playback is, 0–1. The scrubber holds no
   * timer: the player owns the clock and passes the share in on each tick.
   */
  progress: number;
  /** The accessible name. */
  label?: string;
  className?: string;
}

const clamp = (n: number, min: number, max: number) =>
  Number.isNaN(n) ? min : Math.min(max, Math.max(min, n));

/** One decimal of a percent: smooth enough for a segment, free of float noise. */
const percent = (share: number) => Math.round(share * 1000) / 10;

type SegmentState = 'done' | 'current' | 'pending';

const stateOf = (step: number, current: number): SegmentState => {
  if (step < current) return 'done';
  return step === current ? 'current' : 'pending';
};

/**
 * Playback's progress through a tour: one segment per tour step, the steps
 * already played filled, the current one filling with `progress`, the ones to
 * come on the muted ground. Static: it draws what it is given and nothing
 * moves on mount.
 *
 * Told to assistive tech as one progress bar over the whole tour, with the
 * step in words, so the place never rests on the fill alone.
 */
export function Scrubber({
  steps,
  current,
  progress,
  label = 'Tour progress',
  className,
}: ScrubberProps) {
  const count = Math.max(1, Math.floor(steps));
  const step = clamp(Math.floor(current), 1, count);
  const share = clamp(progress, 0, 1);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(((step - 1 + share) / count) * 100)}
      aria-valuetext={`Step ${step} of ${count}`}
      className={clsx('ds-scrubber', className)}
    >
      {Array.from({ length: count }, (_, index) => {
        const state = stateOf(index + 1, step);
        return (
          <span key={index} className="ds-scrubber__segment" data-state={state}>
            {state === 'current' && (
              <span
                className="ds-scrubber__elapsed"
                style={{ width: `${percent(share)}%` }}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
