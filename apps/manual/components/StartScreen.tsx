import NextLink from 'next/link';
import { Link } from '@gate/ui';
import { Prose, TourStep, VideoFacade } from '@gate/ui-extend';
import { StartTour } from '@/components/StartTour';
import type { StartScreenProps } from '@/lib/start';

/**
 * A phone's window onto a still, in CSS px: the 390 px viewport less the
 * container's gutters and the card's padding and hairline at that width. Below
 * 768 px each still is cut to it round its callouts rather than shrunk whole.
 */
const PHONE_CROP = { width: 308, height: 192 } as const;

/** "5 steps · about 92 s · captions on, no sound": what a press of Play starts. */
export function playLine(steps: number, seconds: number): string {
  const count = steps === 1 ? '1 step' : `${steps} steps`;

  return `${count} · about ${seconds} s · captions on, no sound`;
}

/** "0:28": a length in whole seconds, as a player's clock says it. */
function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "Watch it narrated on YouTube (0:28)": the export's link, and how long it runs. */
export function videoLine(seconds: number): string {
  return `Watch it narrated on YouTube (${clock(seconds)})`;
}

/** "Narrated · 0:28 · on YouTube": the line under the export's poster. */
export function videoCaption(seconds: number): string {
  return `Narrated · ${clock(seconds)} · on YouTube`;
}

/**
 * `/start`, the console tour read as a page: the title and lead, Play with what
 * it starts beside the narrated export's poster, then each tour step in full — title, lede, its still with the
 * numbered callouts, the same numbers as a list, the scenario that checks it at
 * merge and the live link into the console.
 *
 * Every still is from the sample console, at the step's address; the stills
 * lane photographs it and the page names it. The props are built by
 * `lib/start.ts` from the committed manifest, and the screen story passes
 * fixture stills in their place, so a still retaken never moves a baseline.
 *
 * Play is a press and never a mount: `StartTour` holds the page and plays the
 * tour over it on a press, here or on the cover, or opens it paused at
 * `?step=n`.
 *
 * The steps are an `<ol>`: they run in order, and the number is the list's. The
 * heading's drawn number is `TourStep`'s, hidden from the accessibility tree.
 */
export function StartScreen({
  title,
  lead,
  seconds,
  steps,
  holds,
  trailer,
  video,
}: StartScreenProps) {
  return (
    <StartTour
      holds={holds}
      lead={lead}
      playLine={playLine(steps.length, seconds)}
      steps={steps.map(({ title, lede, still, callouts }) => ({
        title,
        lede,
        still,
        callouts,
      }))}
      title={title}
      video={
        video && (
          <VideoFacade
            caption={videoCaption(video.seconds)}
            embedSrc={video.embed}
            href={video.href}
            label={videoLine(video.seconds)}
            poster={video.poster}
            title={`The console tour, narrated (${clock(video.seconds)})`}
          />
        )
      }
    >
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
    </StartTour>
  );
}
