import type { ManualFeature } from './gherkin';

/**
 * The manual's inventory guards: the checks that keep what it publishes from
 * moving without anyone deciding it should.
 *
 * Content cannot drift — the pages are parsed from the live `.feature` files at
 * build time, so a changed step changes the page in the same commit. What can
 * move unnoticed is the inventory: a scenario added or deleted, a page left with
 * no prose, a source opened for a page nobody publishes, a tour step whose text
 * the page stopped showing.
 *
 * Each guard takes what the app already holds and returns what is wrong, empty
 * when nothing is, so a failing test prints the problem rather than a boolean.
 * None reads a file: the app's tests read their sources and hand the text in.
 */

/** Every value that appears more than once, once each, in first-seen order. */
export function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }

  return [...repeated];
}

/** Where two lists of keys that should name the same pages part, each side sorted. */
export interface KeyDrift {
  /** Wanted and not had: a page with no entry. */
  missing: string[];
  /** Had and not wanted: an entry for a page that does not exist. */
  extra: string[];
}

export function keyDrift(have: readonly string[], want: readonly string[]): KeyDrift {
  return {
    missing: want.filter((key) => !have.includes(key)).sort(),
    extra: have.filter((key) => !want.includes(key)).sort(),
  };
}

/** What a parsed feature lacks before it can be a page: a name and a scenario. */
export function unpublishable(feature: ManualFeature): string[] {
  return [
    ...(feature.name.trim() === '' ? ['the Feature has no name'] : []),
    ...(feature.scenarios.length === 0 ? ['the Feature has no scenarios'] : []),
  ];
}

/**
 * The pin, checked. The fix for a red one is not to update the number: it is to
 * read the page the change lands on and decide whether the prose around it still
 * tells the truth — then update the number.
 */
export function scenarioCountDrift(expected: number, feature: ManualFeature): string[] {
  const found = feature.scenarios.length;

  return found === expected
    ? []
    : [`"${feature.name}" has ${found} scenarios, pinned at ${expected}`];
}

/** What is wrong with a page's prose: none at all, or a paragraph left blank. */
export function blankProse(paragraphs: readonly string[]): string[] {
  if (paragraphs.length === 0) return ['no paragraphs'];

  return paragraphs.flatMap((paragraph, index) =>
    paragraph.trim() === '' ? [`paragraph ${index + 1} is blank`] : [],
  );
}

/**
 * Each needle the text does not show after the one before it — absent, or
 * shown out of order. A needle that is missing leaves the cursor where it was,
 * so one gone step does not report every step after it.
 */
export function outOfOrder(text: string, needles: readonly string[]): string[] {
  const missing: string[] = [];
  let cursor = -1;

  for (const needle of needles) {
    const at = text.indexOf(needle, cursor + 1);

    if (at === -1) missing.push(needle);
    else cursor = at;
  }

  return missing;
}

/** The search parameters an address carries that the surface it opens never reads. */
export function unreadParams(href: string, reads: readonly string[]): string[] {
  return [...new URL(href).searchParams.keys()].filter((name) => !reads.includes(name));
}
