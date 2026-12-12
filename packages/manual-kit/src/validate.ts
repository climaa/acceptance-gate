import type { ManualFeature } from './gherkin';
import { calloutNumber, type Product, type Tour, type TourStep } from './product';

/** Spelled once, as in `tour.ts`: a multi-line message's escape is what a
 *  careless rewrite eats first. */
const NEWLINE = String.fromCharCode(10);

/** Any base will do for reading a relative path's query: only the path and
 *  its search parameters are looked at, never the origin. */
const NOWHERE = 'https://product.invalid';

/**
 * One thing wrong with a tour, said where it is: the tour, the 1-based step
 * and the field to open. `rule` is the numbered refusal it falls under. A
 * refusal of the tour itself (no step, a role the cover does not ask) has no
 * step.
 */
export interface TourRefusal {
  rule: 1 | 2 | 3 | 4 | 5 | 6;
  tour: string;
  step?: number;
  field: string;
  message: string;
}

/** The parsed sources the app passes, keyed by feature name: the feature
 *  file's name without `.feature`. */
export type FeatureSources = Readonly<Record<string, ManualFeature | undefined>>;

type Found = Pick<TourRefusal, 'rule' | 'field'> & { says: string };

const blank = (text: string | undefined): boolean => (text ?? '').trim() === '';

const BLANK_FIELDS = ['title', 'lede', 'alt', 'narration'] as const;

/** Rule 1, for one step: a callout, and no text left empty. */
function textRefusals(step: TourStep): Found[] {
  const found: Found[] = BLANK_FIELDS.filter((field) => blank(step[field])).map(
    (field) => ({ rule: 1, field, says: 'is empty.' }),
  );

  if (step.callouts.length === 0) {
    found.push({ rule: 1, field: 'callouts', says: 'the step has no callout.' });
  }

  step.callouts.forEach((callout, index) => {
    if (!blank(callout.label)) return;
    found.push({
      rule: 1,
      field: `callouts[${calloutNumber(index)}].label`,
      says: 'is empty.',
    });
  });

  return found;
}

/** Rule 2: the anchor names a feature the app passed, a scenario it has, and
 *  a run of that scenario's own steps. */
function anchorRefusals(features: FeatureSources, step: TourStep): Found[] {
  const { anchor } = step;
  const feature = features[anchor.feature];

  if (!feature) {
    return [
      {
        rule: 2,
        field: 'anchor.feature',
        says: `names the feature "${anchor.feature}", which is not among the sources passed.`,
      },
    ];
  }

  const scenario = feature.scenarios.find(
    (candidate) => candidate.name === anchor.scenario,
  );

  if (!scenario) {
    const names = feature.scenarios
      .map((candidate) => `  - ${candidate.name}`)
      .join(NEWLINE);

    return [
      {
        rule: 2,
        field: 'anchor.scenario',
        says:
          `anchors on "${anchor.scenario}", which the feature "${anchor.feature}" does not have. ` +
          `Its scenarios are:${NEWLINE}${names}`,
      },
    ];
  }

  if (!anchor.steps) return [];

  const [from, to] = anchor.steps;
  const count = scenario.steps.length;

  if (from >= 1 && from <= to && to <= count) return [];

  return [
    {
      rule: 2,
      field: 'anchor.steps',
      says: `${from}–${to} is not a run of "${scenario.name}", which has ${count} steps.`,
    },
  ];
}

/** Rule 3: an app-relative address, carrying none of the product's asks. */
function pathRefusals(product: Product, path: string): Found[] {
  if (!path.startsWith('/') || path.startsWith('//')) {
    return [{ rule: 3, field: 'path', says: `"${path}" is not app-relative (/…).` }];
  }

  const { searchParams } = new URL(path, NOWHERE);

  return product.asks
    .filter((ask) => searchParams.has(ask))
    .map((ask) => ({
      rule: 3 as const,
      field: 'path',
      says: `carries the ask "${ask}", a press that already happened in somebody else's tab.`,
    }));
}

/** Rule 4: a live link has both its address and its words. */
function linkRefusals(product: Product, step: TourStep): Found[] {
  if (step.path === undefined) {
    return step.action === undefined
      ? []
      : [{ rule: 4, field: 'action', says: 'the step has no path for it to link to.' }];
  }

  if (product.liveUrl === undefined || !blank(step.action)) return [];

  return [
    {
      rule: 4,
      field: 'action',
      says: `the product is live at ${product.liveUrl}, so the step's path needs a link text.`,
    },
  ];
}

/** Rule 5: the page that shows the anchor is one of the product's. */
function pageRefusals(product: Product, step: TourStep): Found[] {
  const { page } = step.anchor;

  if (page === undefined || product.pages.some((candidate) => candidate.slug === page)) {
    return [];
  }

  return [
    {
      rule: 5,
      field: 'anchor.page',
      says: `names the page "${page}", which is not one of the product's pages.`,
    },
  ];
}

function stepRefusals(
  product: Product,
  features: FeatureSources,
  tour: Tour,
  step: TourStep,
  index: number,
): TourRefusal[] {
  const found = [
    ...textRefusals(step),
    ...anchorRefusals(features, step),
    ...(step.path === undefined ? [] : pathRefusals(product, step.path)),
    ...linkRefusals(product, step),
    ...pageRefusals(product, step),
  ];

  return found.map(({ rule, field, says }) => ({
    rule,
    tour: tour.slug,
    step: index + 1,
    field,
    message: `Tour "${tour.slug}", step ${index + 1} "${step.title}", field ${field}: ${says}`,
  }));
}

/** Rules 1 and 6 for the tour itself: a step, a title, and a role the cover
 *  asks about when there is a role question. */
function tourRefusals(tour: Tour, roles: readonly string[] | undefined): TourRefusal[] {
  const found: Found[] = [];

  if (blank(tour.title)) found.push({ rule: 1, field: 'title', says: 'is empty.' });

  if (tour.steps.length === 0) {
    found.push({ rule: 1, field: 'steps', says: 'the tour has no step.' });
  }

  if (roles && (tour.role === undefined || !roles.includes(tour.role))) {
    found.push({
      rule: 6,
      field: 'role',
      says: `"${tour.role ?? ''}" is not one of the cover's roles: ${roles.join(', ')}.`,
    });
  }

  return found.map(({ rule, field, says }) => ({
    rule,
    tour: tour.slug,
    field,
    message: `Tour "${tour.slug}", field ${field}: ${says}`,
  }));
}

/**
 * Every way a product's tours are broken, empty when none is.
 *
 * 1. a tour with no step; a step with no callout; a label, title, lede, alt or
 *    narration that is empty;
 * 2. an anchor whose feature is not among `features`, whose scenario is not in
 *    that feature (the message lists the ones that are, because the fix is
 *    almost always a rename), or whose step range is not a run of the
 *    scenario's own steps;
 * 3. a path that is not app-relative, or that carries one of the product's asks;
 * 4. a path without an action when the product has a `liveUrl`; an action
 *    without a path;
 * 5. an anchor's page that is not one of the product's pages;
 * 6. a tour whose role is not one of `roles` — checked only when the caller
 *    passes the cover's roles: a one-product manual has no role question.
 *
 * `features` is the parsed sources keyed by feature name (the file's name
 * without `.feature`): the kit reads no file, so the caller parses and hands
 * the result in. A step may anchor on a feature no page publishes.
 */
export function validateProduct(
  product: Product,
  features: FeatureSources,
  roles?: readonly string[],
): TourRefusal[] {
  return product.tours.flatMap((tour) => [
    ...tourRefusals(tour, roles),
    ...tour.steps.flatMap((step, index) =>
      stepRefusals(product, features, tour, step, index),
    ),
  ]);
}
