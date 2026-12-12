import NextLink from 'next/link';
import { Button, Link, Prose, Stack, TourStep } from '@gate/ui';
import type { StartScreenProps } from '@/lib/start';

export type { StartScreenProps } from '@/lib/start';

/**
 * A phone's window onto a still, in CSS px: the 390 px viewport less the
 * container's gutters and the card's padding and hairline at that width. Below
 * 768 px each still is cut to it round its callouts rather than shrunk whole.
 */
const PHONE_CROP = { width: 308, height: 192 } as const;

/** lucide `play`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev */
function PlayGlyph() {
  return (
    <svg
      aria-hidden="true"
      className="manual-start__glyph"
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

/** "5 steps · about 93 s · captions on, no sound": what a press of Play starts. */
export function playLine(steps: number, seconds: number): string {
  const count = steps === 1 ? '1 step' : `${steps} steps`;

  return `${count} · about ${seconds} s · captions on, no sound`;
}

/**
 * `/start`, the console tour read as a page: the title and lead, Play with what
 * it starts, then each tour step in full — title, lede, its still with the
 * numbered callouts, the same numbers as a list, the scenario that checks it at
 * merge and the live link into the console.
 *
 * Every still is from the sample console, at the step's address; the stills
 * lane photographs it and the page names it. The props are built by
 * `lib/start.ts` from the committed manifest, and the screen story passes
 * fixture stills in their place, so a still retaken never moves a baseline.
 *
 * Play is a press and never a mount. Playback is not built yet, so the button
 * is drawn where the tour starts it and is disabled until it can.
 *
 * The steps are an `<ol>`: they run in order, and the number is the list's. The
 * heading's drawn number is `TourStep`'s, hidden from the accessibility tree.
 */
export function StartScreen({ title, lead, seconds, steps, trailer }: StartScreenProps) {
  return (
    <Stack gap={8}>
      <Stack gap={4}>
        <h1 className="manual-title">{title}</h1>
        <Prose>
          <p>{lead}</p>
        </Prose>
        <div className="manual-start__play">
          <Button disabled type="button">
            <PlayGlyph />
            Play the tour
          </Button>
          <span className="manual-start__play-line">
            {playLine(steps.length, seconds)}
          </span>
        </div>
      </Stack>

      <ol className="manual-start__tour" role="list">
        {steps.map((step, index) => (
          // By title, not position: the titles are distinct by construction —
          // `__tests__/tour.test.ts` says so — and a positional key renumbers
          // every step below an insertion.
          <TourStep key={step.title} {...step} crop={PHONE_CROP} number={index + 1} />
        ))}
      </ol>

      <Prose>
        <p>
          {trailer.before}{' '}
          <Link as={NextLink} href="/">
            {trailer.link}
          </Link>
          {trailer.after}
        </p>
      </Prose>
    </Stack>
  );
}
