/**
 * The Acceptance dimension: how many scenarios visit each deployed app.
 *
 * Scenarios are counted from the `.feature` source with the Gherkin parser, the
 * way the suite runs them: a Scenario is one, a Scenario Outline is one per
 * example row, a Background is none. In a repository whose Playwright configs can
 * be read, a scenario none of them keeps is not counted (`bdd-lanes.ts`). Which app a feature visits comes from the
 * hand-kept map in `features.ts`; a feature it does not name is refused upstream,
 * before anything is counted.
 */
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';

import type { DiscoveredAcceptance } from '../discover.ts';
import { FEATURE_MAP, type FeatureMap, featureName } from '../features.ts';
import type { Workspace } from '../measurement.ts';

type GherkinDocument = ReturnType<InstanceType<typeof Parser>['parse']>;
type Child = NonNullable<GherkinDocument['feature']>['children'][number];

/** The parser asks for ids; nothing here reads one. */
const NO_ID = () => '';

const namesOf = (tags: readonly { name: string }[]) => tags.map(({ name }) => name);

/** One scenario as it runs: an outline is one per example row, each under the outline's name. */
export interface WrittenScenario {
  name: string;
  /** Its feature's tags, its rule's, its own and its examples'. */
  tags: string[];
}

function scenariosIn(
  children: readonly Child[],
  inherited: readonly string[],
): WrittenScenario[] {
  return children.flatMap((child) => {
    if (child.rule)
      return scenariosIn(child.rule.children, [
        ...inherited,
        ...namesOf(child.rule.tags),
      ]);
    const scenario = child.scenario;
    if (!scenario) return [];
    const { name } = scenario;
    const own = [...inherited, ...namesOf(scenario.tags)];
    if (scenario.examples.length === 0) return [{ name, tags: own }];
    return scenario.examples.flatMap((table) =>
      table.tableBody.map(() => ({ name, tags: [...own, ...namesOf(table.tags)] })),
    );
  });
}

/** The scenarios one `.feature` file holds, each by its name and its tags. */
export function scenariosOf(source: string): WrittenScenario[] {
  const parser = new Parser(new AstBuilder(NO_ID), new GherkinClassicTokenMatcher());
  const feature = parser.parse(source).feature;
  return feature ? scenariosIn(feature.children, namesOf(feature.tags)) : [];
}

/** The scenarios one `.feature` file holds, each by its tags. */
export const scenarioTags = (source: string): string[][] =>
  scenariosOf(source).map(({ tags }) => tags);

/** The scenarios one `.feature` file runs. */
export const countScenarios = (source: string): number => scenariosOf(source).length;

/** A feature file's scenarios that no lane runs, by name. */
export interface NotRun {
  /** From the repository's root. */
  file: string;
  scenarios: string[];
}

type AcceptanceValue = Workspace['dimensions']['acceptance'];

/**
 * Every deployed app's Acceptance value, keyed by workspace path, from the
 * scenario count of each feature (keyed by feature name). Local features run on a
 * machine with a data directory, never in the suite, so they never make an app
 * visited. `map` is the measured repository's: this one's unless another is given.
 * `notRun` are the scenarios written and run by no lane, kept with the app their
 * feature visits; a feature that visits none keeps them nowhere.
 */
export function acceptanceValues(
  counts: Readonly<Record<string, number>>,
  map: FeatureMap = FEATURE_MAP,
  notRun: readonly NotRun[] = [],
): Record<string, AcceptanceValue> {
  const values: Record<string, AcceptanceValue> = {};
  for (const [app, path] of Object.entries(map.apps)) {
    const own = notRun
      .filter(({ file }) => map.features[featureName(file)] === app)
      .sort((a, b) => (a.file < b.file ? -1 : 1));
    const visiting = Object.entries(counts)
      .filter(([name]) => map.features[name] === app && !map.localFeatures.includes(name))
      .sort(([a], [b]) => (a < b ? -1 : 1));
    values[path] = {
      dimension: 'acceptance',
      state: 'measured',
      scenarios: visiting.reduce((sum, [, n]) => sum + n, 0),
      features: visiting.map(([name]) => name),
      ...(own.length > 0 && { notRun: own }),
    };
  }
  return values;
}

/**
 * What a level-1 audit counts of the acceptance suite, for the repository: a
 * Gherkin suite's scenarios from its `.feature` sources, as above; a Playwright
 * or Cypress suite's spec files as the discovery counted them, since its tests
 * cannot be counted without running it. `specFilesCounted` says which.
 */
export function auditSuiteCount(
  acceptance: DiscoveredAcceptance,
  featureSources: readonly string[],
): number {
  if (acceptance.kind !== 'gherkin') return acceptance.specs;
  return featureSources.reduce((sum, source) => sum + countScenarios(source), 0);
}

const SPEC_FILE_SUITES = { playwright: 'Playwright', cypress: 'Cypress' } as const;

/**
 * What a level-1 audit counted of a Playwright or Cypress suite, in the words
 * both the console and the report show: spec files, never scenarios, and for
 * the repository, since nothing ties a spec file to one app. `undefined` for a
 * Gherkin suite, whose scenarios are counted, and for no suite at all.
 */
export function specFilesCounted(acceptance: DiscoveredAcceptance): string | undefined {
  if (acceptance.kind !== 'playwright' && acceptance.kind !== 'cypress') return undefined;
  const n = acceptance.specs;
  return (
    `${n} ${SPEC_FILE_SUITES[acceptance.kind]} spec ${n === 1 ? 'file' : 'files'}, ` +
    'counted for the repository: level 1 counts files, not scenarios, and ties none to one app'
  );
}

function auditValue(
  acceptance: DiscoveredAcceptance,
  scenarios: number,
): AcceptanceValue {
  if (acceptance.kind === 'none')
    return {
      dimension: 'acceptance',
      state: 'unmeasured',
      reason: 'No acceptance suite',
    };
  const counted = specFilesCounted(acceptance);
  if (counted !== undefined)
    return { dimension: 'acceptance', state: 'unmeasured', reason: counted };
  return { dimension: 'acceptance', state: 'measured', scenarios, features: [] };
}

/**
 * Every deployed app's Acceptance value in a level-1 audit, where nothing says
 * which app a scenario visits. A Gherkin suite's scenarios are credited to each;
 * a Playwright or Cypress suite's spec files to none, each app left unmeasured
 * with what was counted for the repository; no suite at all leaves each
 * unmeasured for that.
 */
export function auditAcceptanceValues(
  acceptance: DiscoveredAcceptance,
  scenarios: number,
  map: Pick<FeatureMap, 'apps'>,
): Record<string, AcceptanceValue> {
  const value = auditValue(acceptance, scenarios);
  return Object.fromEntries(Object.values(map.apps).map((path) => [path, { ...value }]));
}
