/**
 * What a manual is the manual of, and the tours it walks a reader through.
 *
 * Generic in their slugs, so an app narrows `slug` to the union of the pages it
 * publishes and a step naming a page it does not is a type error before it is
 * a refusal.
 *
 * Numbers are not authored. A callout's number is its index + 1 and a still's
 * id is `<tour>/<step index + 1>`: both are derived by the functions at the
 * bottom of this file and neither is a field here, so reordering a list can
 * never leave a number pointing at the wrong thing.
 */

/** A theme a still is captured in. */
export type Theme = 'light' | 'dark';

/** A language a manual publishes. The parent publishes `en` only. */
export type Locale = 'en' | 'es';

/** One published reference page: one `.feature` file, read whole. */
export interface Page<PageSlug extends string = string> {
  /** The URL segment, and the key everything joins on. */
  slug: PageSlug;
  /** Repository-root-relative POSIX path of the feature the page renders,
   *  under the acceptance root. */
  featurePath: string;
  /** The page's own title. Free to differ from the `Feature:` line. */
  title: string;
  /** Pinned scenario count: the one number a human maintains. */
  expectedScenarios: number;
}

/** An inclusive, 1-based run of a scenario's own steps (Background excluded),
 *  for a scenario that anchors more than one tour step. */
export type StepRange = readonly [from: number, to: number];

/**
 * The acceptance scenario that checks at merge what a tour step shows.
 *
 * Joined on the feature, not on a published page, so a step can stand on a
 * feature no reference page shows.
 */
export interface Anchor<PageSlug extends string = string> {
  /** The feature's file name without `.feature`. */
  feature: string;
  /** The reference page that shows the feature, when one does. */
  page?: PageSlug;
  /** The exact `Scenario:` name. */
  scenario: string;
  /** The part of the scenario this step stands on. Absent: all of it. */
  steps?: StepRange;
}

/** Where a callout is set: located the way the step definitions locate it. */
export type CalloutTarget =
  { role: string; name: string; exact?: boolean } | { testId: string };

/** A numbered circle on a still and the line it says. */
export interface Callout {
  /** What the number points at, in the reader's words. */
  label: string;
  target: CalloutTarget;
}

/** One stop of a tour. */
export interface TourStep<PageSlug extends string = string> {
  /** The task, in the reader's words. */
  title: string;
  /** One or two sentences; the caption's second line. */
  lede: string;
  anchor: Anchor<PageSlug>;
  /** The step's address in the still's world, and the live link's when the
   *  product has a `liveUrl`. */
  path?: string;
  /** The live link's text, written per step. */
  action?: string;
  /** In reading order; numbered by position. */
  callouts: readonly Callout[];
  /** The still's alternative text, one for both themes. */
  alt: string;
  /** The export's spoken line and its caption. Never contradicts the lede. */
  narration: string;
}

/** A short ordered walk through a product. */
export interface Tour<
  PageSlug extends string = string,
  TourSlug extends string = string,
> {
  slug: TourSlug;
  title: string;
  /** The role question's answer it belongs to; absent in a one-product manual. */
  role?: string;
  /** The task in one sentence: the tour card's body. */
  task: string;
  steps: readonly TourStep<PageSlug>[];
  /** The export's public URL, once uploaded. */
  video?: { youtube: string };
}

export interface Product<
  PageSlug extends string = string,
  TourSlug extends string = string,
> {
  /** File-system key, e.g. `visual-diff`. */
  slug: string;
  title: string;
  /** The cover's one line for this product. */
  promise: string;
  /** Non-empty; the first is the default. */
  locales: readonly [Locale, ...Locale[]];
  /** The deployed instance. Absent: no live links. */
  liveUrl?: string;
  /** The size every still of this product is captured at. */
  stillViewport: { width: number; height: number };
  /** How a scenario's tag is said on the page. */
  tagStates?: {
    /** e.g. `["@core"]` → "checked in the core". */
    core?: readonly string[];
    /** e.g. `["@phase-c"]` → "not yet checked". */
    notYetChecked?: readonly string[];
  };
  /**
   * The plan's ask list: search parameters that are a press rather than a
   * position — the console's compare nonce `cn`. A tour address carrying one
   * replays somebody else's press, so the validator refuses it.
   */
  asks: readonly string[];
  /** Array order is page order. */
  pages: readonly Page<PageSlug>[];
  tours: readonly Tour<PageSlug, TourSlug>[];
}

/** A still's id: the tour's slug and the step's 1-based position. */
export function stillId(tour: Pick<Tour, 'slug'>, stepIndex: number): string {
  return `${tour.slug}/${stepIndex + 1}`;
}

/** The number a callout's circle and list item show. */
export function calloutNumber(calloutIndex: number): number {
  return calloutIndex + 1;
}
