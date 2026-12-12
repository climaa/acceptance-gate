import type { ManualFeature, ManualStep } from './gherkin';
import type { Anchor } from './product';

/** Spelled once, because the throw below builds a multi-line message and an
 *  inline escape is the thing a careless rewrite eats first. */
const NEWLINE = String.fromCharCode(10);

/** What a tour step has to say for it to be joined to a scenario. */
export interface TourAnchor {
  title: string;
  /** The feature and the exact `Scenario:` name it joins on. */
  anchor: Pick<Anchor, 'feature' | 'scenario'>;
  /** Console-relative. Resolved against the console's address. */
  path: string;
}

/** The feature a step's anchor names, already parsed. */
export interface AnchorSource {
  /** Printed when the anchor dangles: it is the file to open. */
  featurePath: string;
  feature: ManualFeature;
}

/** An authored step, joined to the scenario that vouches for it. */
export type ResolvedTourStep<Step extends TourAnchor> = Step & {
  /** The absolute address, `path` resolved against the deployed console. */
  href: string;
  /** The anchoring scenario's real steps, as the `.feature` file writes them. */
  steps: readonly ManualStep[];
};

/**
 * One step, joined — and the point at which the tour refuses to be wrong.
 *
 * The scenario's steps are the parse of the `.feature` file the reference pages
 * are built from, so a step's rendered Gherkin cannot drift for the reason those
 * pages cannot.
 *
 * What it can do is dangle. A scenario renamed or deleted leaves the authored
 * sentence above it pointing at nothing, and the honest failure for that is
 * loud: this throws, the page calls it during the build, and the build stops.
 * Silently dropping the step would publish a tour missing a link with nobody
 * told; rendering the sentence alone would publish a promise the suite no
 * longer makes.
 *
 * The message names what it looked for and lists what the feature actually has,
 * because the fix is almost always a rename and the new name is right there.
 *
 * `source` is `undefined` when the step's anchor names a feature the caller
 * has no source for: the caller's lookup is a list a future edit could shorten
 * without the feature's name noticing.
 */
export function resolveStep<Step extends TourAnchor>(
  step: Step,
  source: AnchorSource | undefined,
  consoleUrl: string,
): ResolvedTourStep<Step> {
  if (!source) {
    throw new Error(
      `Tour step "${step.title}" anchors on the feature "${step.anchor.feature}", which has no source.`,
    );
  }

  const { scenarios } = source.feature;
  const { scenario: name } = step.anchor;
  const found = scenarios.find((scenario) => scenario.name === name);

  if (!found) {
    const names = scenarios.map((scenario) => `  - ${scenario.name}`).join(NEWLINE);

    throw new Error(
      `Tour step "${step.title}" anchors on the scenario "${name}", ` +
        `which ${source.featurePath} no longer has. Its scenarios are:${NEWLINE}${names}`,
    );
  }

  return {
    ...step,
    href: new URL(step.path, consoleUrl).toString(),
    steps: found.steps,
  };
}
