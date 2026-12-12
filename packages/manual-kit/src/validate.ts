import type { ManualFeature } from './gherkin';
import {
  calloutNumber,
  type Callout,
  type Product,
  type Tour,
  type TourStep,
} from './product';

/** Spelled once, as in `tour.ts`: a multi-line message's escape is what a
 *  careless rewrite eats first. */
const NEWLINE = String.fromCharCode(10);

/**
 * One thing wrong with a tour, said where it is: the tour, the 1-based step
 * and the field to open. `rule` is the numbered refusal it falls under.
 */
export interface TourRefusal {
  rule: 1 | 2 | 3 | 4 | 5 | 6;
  tour: string;
  step: number;
  field: string;
  message: string;
}

/** Where a step sits, for the message. */
interface At {
  tour: Tour;
  index: number;
  step: TourStep;
}

type Found = Pick<TourRefusal, 'rule' | 'field'> & { says: string };

const blank = (text: string | undefined): boolean => (text ?? '').trim() === '';

/** Rules 1–3: the anchor names a published page, a scenario that page's
 *  feature has, and a run of that scenario's steps. */
function anchorRefusals(
  product: Product,
  features: Readonly<Record<string, ManualFeature | undefined>>,
  step: TourStep,
): Found[] {
  const page = product.pages.find((candidate) => candidate.slug === step.slug);
  const feature = page && features[page.slug];

  if (!page || !feature) {
    return [
      {
        rule: 1,
        field: 'slug',
        says: `names the page "${step.slug}", which the product does not publish.`,
      },
    ];
  }

  const scenario = feature.scenarios.find(
    (candidate) => candidate.name === step.scenario,
  );

  if (!scenario) {
    const names = feature.scenarios
      .map((candidate) => `  - ${candidate.name}`)
      .join(NEWLINE);

    return [
      {
        rule: 2,
        field: 'scenario',
        says:
          `anchors on "${step.scenario}", which ${page.featurePath} does not have. ` +
          `Its scenarios are:${NEWLINE}${names}`,
      },
    ];
  }

  const range = step.steps;
  const count = scenario.steps.length;

  if (range && !(range.from >= 1 && range.from <= range.to && range.to <= count)) {
    return [
      {
        rule: 3,
        field: 'steps',
        says: `${range.from}–${range.to} is not a run of "${scenario.name}", which has ${count} steps.`,
      },
    ];
  }

  return [];
}

/** Rule 4: an address on the product, carrying none of its asks. */
function pathRefusals(product: Product, path: string): Found[] {
  const base = new URL(product.liveUrl);
  const url = new URL(path, base);

  if (!path.startsWith('/') || path.startsWith('//') || url.origin !== base.origin) {
    return [
      {
        rule: 4,
        field: 'path',
        says: `"${path}" is not an address relative to ${product.liveUrl}.`,
      },
    ];
  }

  return product.asks
    .filter((ask) => url.searchParams.has(ask))
    .map((ask) => ({
      rule: 4 as const,
      field: 'path',
      says: `carries the ask "${ask}", a press that already happened in somebody else's tab.`,
    }));
}

/** What is wrong with one callout: a blank field, or a target already taken. */
function calloutRefusals(
  callout: Callout,
  index: number,
  before: readonly Callout[],
): Found[] {
  const field = (name: string) => `callouts[${calloutNumber(index)}].${name}`;
  const fields = ['target', 'label', 'narration'] as const;
  const blanks: Found[] = fields
    .filter((name) => blank(callout[name]))
    .map((name) => ({ rule: 5, field: field(name), says: 'is blank.' }));
  const taken = before.findIndex((other) => other.target === callout.target);

  if (blank(callout.target) || taken === -1) return blanks;

  return [
    ...blanks,
    {
      rule: 5,
      field: field('target'),
      says: `"${callout.target}" is already callout ${calloutNumber(taken)}'s.`,
    },
  ];
}

/** Rules 5 and 6: a step with a still has callouts and alternative text, and
 *  a step without one has neither callouts to set nor a still to describe. */
function stillRefusals(step: TourStep): Found[] {
  const { callouts } = step;

  if (step.path === undefined) {
    return callouts.length === 0
      ? []
      : [
          {
            rule: 5,
            field: 'callouts',
            says: 'the step has no path, so it has no still to set them on.',
          },
        ];
  }

  const found: Found[] =
    callouts.length === 0
      ? [
          {
            rule: 5,
            field: 'callouts',
            says: 'the step has a path, so its still needs at least one callout.',
          },
        ]
      : callouts.flatMap((callout, index) =>
          calloutRefusals(callout, index, callouts.slice(0, index)),
        );

  return blank(step.alt)
    ? [
        ...found,
        {
          rule: 6,
          field: 'alt',
          says: 'the step has a still, which needs alternative text.',
        },
      ]
    : found;
}

function stepRefusals(
  product: Product,
  features: Readonly<Record<string, ManualFeature | undefined>>,
  { tour, index, step }: At,
): TourRefusal[] {
  const found = [
    ...anchorRefusals(product, features, step),
    ...(step.path === undefined ? [] : pathRefusals(product, step.path)),
    ...stillRefusals(step),
  ];

  return found.map(({ rule, field, says }) => ({
    rule,
    tour: tour.slug,
    step: index + 1,
    field,
    message: `Tour "${tour.slug}", step ${index + 1} "${step.title}", field ${field}: ${says}`,
  }));
}

/**
 * Every way a product's tours are broken, empty when none is.
 *
 * 1. a step names a page the product does not publish;
 * 2. its scenario is not in that page's feature (the message lists the ones
 *    that are, because the fix is almost always a rename);
 * 3. its step range is not a run of that scenario's steps;
 * 4. its path leaves the product or carries one of the product's asks;
 * 5. its callouts do not fit its still: none on a step with a path, any on a
 *    step without one, a blank target, label or narration, a target twice;
 * 6. a step with a still has no alternative text.
 *
 * `features` is each published page's parse, keyed by slug: the kit reads no
 * file, so the caller parses and hands the text's result in.
 */
export function validateProduct(
  product: Product,
  features: Readonly<Record<string, ManualFeature | undefined>>,
): TourRefusal[] {
  return product.tours.flatMap((tour) =>
    tour.steps.flatMap((step, index) =>
      stepRefusals(product, features, { tour, index, step }),
    ),
  );
}
