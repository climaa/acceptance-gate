import {
  calloutNumber,
  stillId,
  type Still as ManifestStill,
  type StillBox,
  type StillsManifest,
} from '@gate/manual-kit';
import type { TourStepProps } from '@gate/ui-extend';

import { toStepItems } from '@/components/steps';
import { TOUR_LEAD, TOUR_TITLE, TOUR_TRAILER, TOUR_VIDEO } from '@/content/tour';
import { TOUR_SLUG } from '@/lib/allowlist';
import { tourSeconds } from '@/lib/duration';
import { timeline, type Holds } from '@/lib/playback';
import { STILLS } from '@/lib/stills';
import { resolveTour } from '@/lib/tour';

/** One tour step as `/start` reads it: `TourStep`'s props, less what the page sets for all. */
export type StartStep = Omit<
  TourStepProps,
  'number' | 'crop' | 'headingLevel' | 'lede'
> & {
  /** Plain text: playback captions it and the transcript lists it. */
  lede: string;
};

export interface StartScreenProps {
  title: string;
  lead: string;
  /** How long playback runs, in whole seconds: §7.5's pacing over the tour. */
  seconds: number;
  steps: readonly StartStep[];
  /** Each step's callouts' holds at 1×, in seconds: playback's clock. */
  holds: Holds;
  trailer: typeof TOUR_TRAILER;
  /** The tour's export on YouTube: its page, its player, its length and its poster. */
  video?: {
    href: string;
    embed: string;
    seconds: number;
    poster: { src: string; width: number; height: number };
  };
}

/** The still the manifest holds for one step, in the parent's one locale. */
function stillOf(manifest: StillsManifest, id: string): ManifestStill {
  const still = manifest.stills.find(
    (candidate) => candidate.id === id && candidate.locale === 'en',
  );

  if (!still) {
    throw new Error(
      `No still "${id}" in content/stills/${manifest.product}.json: run pnpm manual:stills.`,
    );
  }

  return still;
}

/** Where callout `n` was measured on a still. */
function boxOf(still: ManifestStill, n: number): StillBox {
  const callout = still.callouts.find((candidate) => candidate.n === n);

  if (!callout) throw new Error(`Still "${still.id}" has no box for callout ${n}.`);

  return callout.box;
}

/**
 * What `/start` shows: the tour's title and lead, its computed length, then
 * each step with its still, its callouts numbered on it and under it, the
 * scenario that checks it and the live link.
 *
 * A callout's label is the tour's, its box the manifest's, joined by place: the
 * stills validator (`__tests__/sync.test.ts`) refuses a manifest whose
 * callouts are not the step's one to one, in order.
 */
export function startProps(manifest: StillsManifest = STILLS): StartScreenProps {
  const tour = resolveTour();

  return {
    title: TOUR_TITLE,
    lead: TOUR_LEAD,
    seconds: Math.round(tourSeconds(tour)),
    holds: timeline(tour),
    trailer: TOUR_TRAILER,
    video: {
      href: TOUR_VIDEO.youtube,
      embed: TOUR_VIDEO.embed,
      seconds: TOUR_VIDEO.seconds,
      poster: TOUR_VIDEO.poster,
    },
    steps: tour.map((step, index) => {
      const still = stillOf(manifest, stillId({ slug: TOUR_SLUG }, index));

      return {
        title: step.title,
        lede: step.lede,
        still: {
          light: still.files.light,
          dark: still.files.dark,
          width: still.viewport.width,
          height: still.viewport.height,
          alt: step.alt,
        },
        callouts: step.callouts.map((callout, at) => ({
          label: callout.label,
          box: boxOf(still, calloutNumber(at)),
        })),
        scenario: step.anchor.scenario,
        steps: toStepItems(step.steps),
        href: step.href,
        action: step.action,
      };
    }),
  };
}
