import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';

/**
 * The AST types live in `@cucumber/messages`, not in `@cucumber/gherkin` — its
 * barrel exports the parser and nothing to describe what the parser returns. So
 * they are derived from the parser's own signature instead of imported.
 *
 * That is not stylistic. Naming `messages.GherkinDocument` would make it a
 * second direct dependency of this workspace, and the whole argument for parsing
 * Gherkin here rather than adopting a docs framework is that it costs exactly
 * one. Structural derivation resolves through gherkin's own `node_modules`
 * under pnpm's strict layout; a named import would not.
 */
type GherkinDocument = ReturnType<InstanceType<typeof Parser>['parse']>;
type GherkinFeature = NonNullable<GherkinDocument['feature']>;
type FeatureChild = GherkinFeature['children'][number];
type GherkinScenario = NonNullable<FeatureChild['scenario']>;
type GherkinStep = GherkinScenario['steps'][number];

/** The keyword as authored. `And` is never resolved to what it continues. */
export type StepKeyword = 'Given' | 'When' | 'Then' | 'And' | 'But' | '*';

const STEP_KEYWORDS: readonly string[] = ['Given', 'When', 'Then', 'And', 'But', '*'];

/**
 * What the keyword MEANS, as gherkin resolves it — a precondition, an act, an
 * assertion, or a continuation of whichever came before.
 *
 * Not derivable from `keyword` without deciding two things a renderer should not
 * decide. Matching `'Given' | 'When' | 'Then'` as strings assumes the English
 * dialect, which gherkin does not; and `And` carries no meaning of its own at
 * all, so a renderer that only sees the word cannot tell "another thing you do"
 * from "another thing you see".
 */
export type StepKeywordType =
  'Context' | 'Action' | 'Outcome' | 'Conjunction' | 'Unknown';

const STEP_KEYWORD_TYPES: readonly string[] = [
  'Context',
  'Action',
  'Outcome',
  'Conjunction',
  'Unknown',
];

export interface ManualStep {
  keyword: StepKeyword;
  /**
   * The keyword's meaning. `And` and `But` are always `Conjunction` — gherkin
   * reports what the word is, not what it continues, so resolving that is a fold
   * over the preceding steps and belongs to whatever renders them.
   *
   * Kept rather than dropped because it is the one thing the source carries that
   * the pages were throwing away. Keeping it does not violate the rule that a
   * keyword is never resolved to its antecedent: this is data gherkin computed,
   * not an interpretation invented here.
   */
  keywordType: StepKeywordType;
  /** Step text with the keyword and surrounding whitespace stripped. */
  text: string;
  /**
   * The step's DataTable, when it carries one. Absent — not empty — otherwise,
   * so a step with no table has no `table` key at all.
   */
  table?: ManualTable;
}

/**
 * A DataTable as the manual renders it: its first row is always the header, and
 * every row after it is data. Gherkin itself gives no row that role, so this is
 * the manual's reading, fixed here once rather than guessed by each renderer.
 */
export interface ManualTable {
  header: string[];
  rows: string[][];
}

export interface ManualScenario {
  name: string;
  /**
   * Authored order, flat — never grouped into Given/When/Then blocks. The
   * console's "The selected job tab is a link" runs When → Then → When → Then,
   * so bucketing by keyword would reorder a reader's steps and misstate the
   * requirement.
   */
  steps: ManualStep[];
  /** Tags as authored, leading `@` included. Empty when untagged. */
  tags: string[];
}

export interface ManualFeature {
  /** The `Feature:` line. */
  name: string;
  /** `Background:` steps, or `[]` when the file declares none. */
  background: ManualStep[];
  scenarios: ManualScenario[];
}

/**
 * The ids gherkin's builder stamps onto nodes are never read here — this parses
 * for prose, not for a test runner — so the generator is a constant rather than
 * a reason to depend on `@cucumber/messages` for its uuid helper.
 */
const NO_ID = () => '';

function unsupported(construct: string, featurePath: string, line: number): Error {
  return new Error(
    `${featurePath}:${line} uses ${construct}, which the manual does not render. ` +
      `Publishing it would quietly drop part of a product requirement — teach ` +
      `@gate/manual-kit's parser to render it, or take the feature off the allowlist.`,
  );
}

function isStepKeyword(keyword: string): keyword is StepKeyword {
  return STEP_KEYWORDS.includes(keyword);
}

/**
 * Narrowed rather than trusted. `keywordType` is optional in gherkin's own type,
 * and a value outside the five it documents would otherwise reach a renderer as
 * a string nobody has a branch for. `Unknown` is one of the five, so an absent
 * or unrecognised value lands on the case that already means "no idea".
 */
function toKeywordType(keywordType: string | undefined): StepKeywordType {
  return keywordType && STEP_KEYWORD_TYPES.includes(keywordType)
    ? (keywordType as StepKeywordType)
    : 'Unknown';
}

type GherkinDataTable = NonNullable<GherkinStep['dataTable']>;

/**
 * Header plus rows, or a refusal. A one-row table is a header over nothing: the
 * manual would draw column names with no data under them, or misread the names
 * as the data — either way the requirement is not what the page shows.
 */
function toTable(dataTable: GherkinDataTable, featurePath: string): ManualTable {
  const [header, ...rows] = dataTable.rows.map((row) =>
    row.cells.map((cell) => cell.value),
  );

  if (!header || rows.length === 0) {
    throw new Error(
      `${featurePath}:${dataTable.location.line} has a DataTable of one row. The ` +
        `manual reads a table's first row as its header, so one row is a header ` +
        `over nothing — add the rows it heads, or drop the table.`,
    );
  }

  return { header, rows };
}

function toStep(step: GherkinStep, featurePath: string): ManualStep {
  if (step.docString) throw unsupported('a DocString', featurePath, step.location.line);

  const keyword = step.keyword.trim();
  if (!isStepKeyword(keyword)) {
    throw unsupported(`the keyword "${keyword}"`, featurePath, step.location.line);
  }

  const parsed: ManualStep = {
    keyword,
    keywordType: toKeywordType(step.keywordType),
    text: step.text,
  };

  return step.dataTable
    ? { ...parsed, table: toTable(step.dataTable, featurePath) }
    : parsed;
}

function toScenario(scenario: GherkinScenario, featurePath: string): ManualScenario {
  if (scenario.examples.length > 0) {
    throw unsupported('a Scenario Outline', featurePath, scenario.location.line);
  }

  return {
    name: scenario.name,
    tags: scenario.tags.map((tag) => tag.name),
    steps: scenario.steps.map((step) => toStep(step, featurePath)),
  };
}

function parseDocument(source: string): GherkinDocument {
  const parser = new Parser(new AstBuilder(NO_ID), new GherkinClassicTokenMatcher());
  return parser.parse(source);
}

/**
 * Turns Gherkin source into what the manual publishes from it.
 *
 * Feature and Scenario descriptions, Feature tags and comments are dropped: they
 * are the author's notes and the runner's filters, not steps a reader performs.
 * A Scenario's tags are kept, and drawn by nobody (see `ManualScenario.tags`).
 *
 * Throws on every construct the manual does not render. None of them appear in the
 * three published features today, and failing loudly is the point: a requirement
 * that starts using one would otherwise publish a page silently missing half of
 * it, which is exactly the drift the manual claims it cannot have.
 *
 * `label` only ever appears in those errors — it is what tells you which file to
 * open.
 */
export function parseFeatureSource(source: string, label: string): ManualFeature {
  const feature = parseDocument(source).feature;

  if (!feature) throw new Error(`${label} declares no Feature.`);

  const background: ManualStep[] = [];
  const scenarios: ManualScenario[] = [];

  for (const child of feature.children) {
    if (child.rule) throw unsupported('a Rule', label, child.rule.location.line);
    if (child.background) {
      background.push(...child.background.steps.map((step) => toStep(step, label)));
    }
    if (child.scenario) scenarios.push(toScenario(child.scenario, label));
  }

  return { name: feature.name, background, scenarios };
}
