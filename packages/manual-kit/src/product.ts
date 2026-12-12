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

/** One published reference page: one `.feature` file, read whole. */
export interface Page<PageSlug extends string = string> {
  /** The URL segment, and the key everything joins on. */
  slug: PageSlug;
  /** Repository-root-relative path of the feature the page renders. */
  featurePath: string;
  /** The page's own title. Free to differ from the `Feature:` line. */
  title: string;
  /** Pinned scenario count: the one number a human maintains. */
  expectedScenarios: number;
}

/** An inclusive, 1-based run of a scenario's steps, for a scenario that
 *  anchors more than one tour step. */
export interface StepRange {
  from: number;
  to: number;
}

/** The acceptance scenario that checks at merge what a tour step shows. */
export interface Anchor<PageSlug extends string = string> {
  /** Which published page the anchoring scenario lives on. */
  slug: PageSlug;
  /** The exact `Scenario:` name. */
  scenario: string;
  /** The part of the scenario this step stands on. Absent: all of it. */
  steps?: StepRange;
}

/** A numbered circle on a still and the line it says. */
export interface Callout {
  /** The element it is set on, located the way the step definitions locate it. */
  target: string;
  /** Its line in the list under the still, and the caption in playback. */
  label: string;
  /** What playback says while this callout is current. */
  narration: string;
}

/** One stop of a tour. */
export interface TourStep<PageSlug extends string = string> extends Anchor<PageSlug> {
  /** The task, in the reader's words. */
  title: string;
  /** One sentence: what they will do, and what will surprise them. */
  lede: string;
  /** Product-relative address the step happens at, and where its still is
   *  taken. A step with none has no still. */
  path?: string;
  /** What the live link says. */
  action?: string;
  /** The still's alternative text, one for both themes. */
  alt?: string;
  /** In reading order; numbered by position. */
  callouts: readonly Callout[];
}

/** A short ordered walk through a product. */
export interface Tour<
  TourSlug extends string = string,
  PageSlug extends string = string,
> {
  slug: TourSlug;
  title: string;
  lede: string;
  steps: readonly TourStep<PageSlug>[];
}

export interface Product<
  ProductSlug extends string = string,
  PageSlug extends string = string,
  TourSlug extends string = string,
> {
  slug: ProductSlug;
  /** The deployed product every step's `path` resolves against. */
  liveUrl: string;
  /**
   * Search parameters that are a press rather than a position — the console's
   * compare nonce `cn`. A tour address carrying one replays somebody else's
   * press, so the validator refuses it.
   */
  asks: readonly string[];
  /** Array order is page order. */
  pages: readonly Page<PageSlug>[];
  tours: readonly Tour<TourSlug, PageSlug>[];
}

/** A still's id: the tour's slug and the step's 1-based position. */
export function stillId(tour: Pick<Tour, 'slug'>, stepIndex: number): string {
  return `${tour.slug}/${stepIndex + 1}`;
}

/** The number a callout's circle and list item show. */
export function calloutNumber(calloutIndex: number): number {
  return calloutIndex + 1;
}
