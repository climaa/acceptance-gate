import { clsx } from 'clsx';
import type { ElementType } from 'react';

import { Button } from '../../atoms/Button/Button';
import { Link } from '../../atoms/Link/Link';
import { Text } from '../../atoms/Text/Text';
import { Thumbnail } from '../../atoms/Thumbnail/Thumbnail';
import { Card } from '../Card/Card';
import type { Still } from '../StillFigure/StillFigure';

export interface TourCardProps {
  /** The tour's cover: one still per theme, described once by its alt. */
  poster: Still;
  title: string;
  /** What the tour walks through, in one sentence. */
  task: string;
  /** How many tour steps the tour has. */
  steps: number;
  /** About how long its playback runs, in seconds. */
  seconds: number;
  /** Where the tour is read as a page. */
  readHref: string;
  /** Starts playback. Playback starts only when asked, so nothing calls it but the button. */
  onPlay: () => void;
  /**
   * A manual that opens on one tour shows it under its `<h1>`; one that lists
   * several under an `<h2>` needs `'h3'`. The level is structure; the look stays.
   */
  headingLevel?: 'h2' | 'h3';
  /** The element the read link renders as: an app names its router link here. */
  as?: ElementType;
  className?: string;
}

/** `TOUR · 5 STEPS · ABOUT 90 S`, in words: the stylesheet sets the case. */
const kicker = (steps: number, seconds: number) =>
  `Tour · ${steps} ${steps === 1 ? 'step' : 'steps'} · about ${seconds} s`;

/** lucide `play`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev */
function PlayGlyph() {
  return (
    <svg
      aria-hidden="true"
      className="ds-tour-card__glyph"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
    </svg>
  );
}

/**
 * A tour offered on a cover: its poster still, how long it is, its title and task,
 * and the two ways in — play it, or read it as a page. The theme picks the poster:
 * both are in the DOM and the stylesheet removes the other, keyed on `[data-theme]`.
 */
export function TourCard({
  poster,
  title,
  task,
  steps,
  seconds,
  readHref,
  onPlay,
  headingLevel = 'h2',
  as,
  className,
}: TourCardProps) {
  return (
    <Card className={clsx('ds-tour-card', className)}>
      <div className="ds-tour-card__poster">
        <Thumbnail
          alt={poster.alt}
          className="ds-tour-card__still ds-tour-card__still--light"
          height={poster.height}
          src={poster.light}
          width={poster.width}
        />
        <Thumbnail
          alt={poster.alt}
          className="ds-tour-card__still ds-tour-card__still--dark"
          height={poster.height}
          src={poster.dark}
          width={poster.width}
        />
      </div>
      <div className="ds-tour-card__text">
        <Text as="p" className="ds-tour-card__kicker" variant="label">
          {kicker(steps, seconds)}
        </Text>
        <Text as={headingLevel} variant="heading-2">
          {title}
        </Text>
        <Text>{task}</Text>
        <div className="ds-tour-card__actions">
          <Button onClick={onPlay} type="button">
            <PlayGlyph />
            Play the tour
          </Button>
          <Link
            as={as}
            className="ds-btn ds-btn--secondary ds-btn--md ds-tour-card__read"
            href={readHref}
          >
            Read it
          </Link>
        </div>
      </div>
    </Card>
  );
}
