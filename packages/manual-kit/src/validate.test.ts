import { describe, expect, it } from 'vitest';
import { parseFeatureSource, type ManualFeature } from './gherkin';
import { calloutNumber, stillId, type Product, type TourStep } from './product';
import { validateProduct, type FeatureSources } from './validate';

const parse = (lines: string[], path: string): ManualFeature =>
  parseFeatureSource(lines.join('\n'), path);

/** Keyed by feature name. `visual-diff-a11y` is a feature no page publishes. */
const FEATURES: FeatureSources = {
  'visual-diff-console': parse(
    [
      'Feature: Console',
      '  Scenario: The console lists the sets',
      '    Given two sets',
      '    When I open the console',
      '    Then I see both',
      '  Scenario: A link opens the modal',
      '    When I follow a link',
      '    Then the modal is open',
    ],
    'features/visual-diff-console.feature',
  ),
  'visual-diff-a11y': parse(
    [
      'Feature: Accessibility',
      '  Scenario: Every story passes axe',
      '    When every story is captured',
      '    Then none has a violation',
    ],
    'features/visual-diff-a11y.feature',
  ),
};

const STEP: TourStep<'console'> = {
  title: 'Open the console',
  lede: 'It opens on the sets.',
  anchor: {
    feature: 'visual-diff-console',
    page: 'console',
    scenario: 'The console lists the sets',
    steps: [2, 3],
  },
  path: '/?mode=compare',
  action: 'See the sets',
  alt: 'The console, listing two sets.',
  narration: 'The console opens on every set.',
  callouts: [
    { label: 'The sets', target: { role: 'table', name: 'Sets' } },
    { label: 'Compare', target: { testId: 'compare' } },
  ],
};

/** Anchored on a feature no page publishes, with no path and so no link. */
const UNPUBLISHED: TourStep<'console'> = {
  title: 'Nothing fails axe',
  lede: 'Every story is checked.',
  anchor: { feature: 'visual-diff-a11y', scenario: 'Every story passes axe' },
  alt: 'A clean axe run.',
  narration: 'Every story is checked for accessibility.',
  callouts: [
    { label: 'The verdict', target: { role: 'status', name: 'Axe', exact: true } },
  ],
};

type FixtureProduct = Product<'console', 'start' | 'empty'>;
type FixtureTour = FixtureProduct['tours'][number];

function productWith(
  steps: TourStep<'console'>[],
  overrides: Partial<FixtureProduct> = {},
  tour: Partial<FixtureTour> = {},
): FixtureProduct {
  return {
    slug: 'fixture',
    title: 'Fixture',
    promise: 'Read a fixture.',
    locales: ['en'],
    liveUrl: 'https://console.example',
    stillViewport: { width: 1280, height: 820 },
    asks: ['cn'],
    pages: [
      {
        slug: 'console',
        featurePath: 'features/visual-diff-console.feature',
        title: 'Console',
        expectedScenarios: 2,
      },
    ],
    tours: [{ slug: 'start', title: 'Start here', task: 'Walk.', steps, ...tour }],
    ...overrides,
  };
}

/** Every message, which is what a failing build prints. */
const messages = (product: Product, roles?: readonly string[]) =>
  validateProduct(product, FEATURES, roles).map((refusal) => refusal.message);

describe('validateProduct', () => {
  it('passes a valid product, a step anchored on a feature no page publishes among them', () => {
    // Arrange
    const product = productWith([STEP, UNPUBLISHED]);

    // Act
    const refusals = validateProduct(product, FEATURES);

    // Assert
    expect(refusals).toEqual([]);
  });

  it('1 refuses a tour with no step, a step with no callout and every empty text', () => {
    // Arrange
    const product = productWith([], {
      tours: [
        { slug: 'empty', title: ' ', task: 'Nothing.', steps: [] },
        {
          slug: 'start',
          title: 'Start here',
          task: 'Walk.',
          steps: [
            { ...STEP, callouts: [], lede: '', alt: ' ', narration: '' },
            { ...STEP, title: '', callouts: [{ ...STEP.callouts[0]!, label: ' ' }] },
          ],
        },
      ],
    });

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "empty", field title: is empty.',
      'Tour "empty", field steps: the tour has no step.',
      'Tour "start", step 1 "Open the console", field lede: is empty.',
      'Tour "start", step 1 "Open the console", field alt: is empty.',
      'Tour "start", step 1 "Open the console", field narration: is empty.',
      'Tour "start", step 1 "Open the console", field callouts: the step has no callout.',
      'Tour "start", step 2 "", field title: is empty.',
      'Tour "start", step 2 "", field callouts[1].label: is empty.',
    ]);
  });

  it('2 refuses an anchor on a feature the app did not pass', () => {
    // Arrange
    const product = productWith([
      { ...STEP, anchor: { ...STEP.anchor, feature: 'visual-diff-gone' } },
    ]);

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field anchor.feature: names the feature ' +
        '"visual-diff-gone", which is not among the sources passed.',
    ]);
  });

  it('2 refuses a scenario the feature does not have, listing the scenarios it does', () => {
    // Arrange
    const product = productWith([
      { ...STEP, anchor: { ...STEP.anchor, scenario: 'A scenario nobody wrote' } },
    ]);

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field anchor.scenario: anchors on ' +
        '"A scenario nobody wrote", which the feature "visual-diff-console" does not have. ' +
        'Its scenarios are:\n' +
        '  - The console lists the sets\n' +
        '  - A link opens the modal',
    ]);
  });

  it('2 refuses a step range outside the scenario, or running backwards', () => {
    // Arrange
    const product = productWith([
      { ...STEP, anchor: { ...STEP.anchor, steps: [3, 4] } },
      { ...STEP, title: 'Backwards', anchor: { ...STEP.anchor, steps: [3, 2] } },
    ]);

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field anchor.steps: 3–4 is not a run of ' +
        '"The console lists the sets", which has 3 steps.',
      'Tour "start", step 2 "Backwards", field anchor.steps: 3–2 is not a run of ' +
        '"The console lists the sets", which has 3 steps.',
    ]);
  });

  it('3 refuses a path that is not app-relative, or that carries an ask', () => {
    // Arrange
    const product = productWith([
      { ...STEP, path: '/?mode=compare&cn=1' },
      { ...STEP, title: 'Elsewhere', path: 'https://other.example/' },
      { ...STEP, title: 'Protocol-relative', path: '//other.example/' },
    ]);

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field path: carries the ask "cn", ' +
        "a press that already happened in somebody else's tab.",
      'Tour "start", step 2 "Elsewhere", field path: "https://other.example/" is not app-relative (/…).',
      'Tour "start", step 3 "Protocol-relative", field path: "//other.example/" is not app-relative (/…).',
    ]);
  });

  it('4 refuses a path with no action on a live product, and an action with no path', () => {
    // Arrange
    const { action: _action, ...withoutAction } = STEP;
    const product = productWith([
      withoutAction,
      { ...UNPUBLISHED, action: 'Go nowhere' },
    ]);

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field action: the product is live at ' +
        "https://console.example, so the step's path needs a link text.",
      'Tour "start", step 2 "Nothing fails axe", field action: the step has no path for it to link to.',
    ]);
  });

  it('4 lets a path stand without an action when the product has no live instance', () => {
    // Arrange
    const { action: _action, ...withoutAction } = STEP;
    const product = productWith([withoutAction], { liveUrl: undefined });

    // Act
    const refusals = validateProduct(product, FEATURES);

    // Assert
    expect(refusals).toEqual([]);
  });

  it("5 refuses an anchor whose page is not one of the product's", () => {
    // Arrange
    const product = productWith([
      { ...STEP, anchor: { ...STEP.anchor, page: 'gone' as 'console' } },
    ]);

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field anchor.page: names the page "gone", ' +
        "which is not one of the product's pages.",
    ]);
  });

  it('6 refuses a role the cover does not ask about, only when the roles are passed', () => {
    // Arrange
    const product = productWith([STEP], {}, { role: 'Designer' });

    // Act
    const withRoles = messages(product, ['Developer', 'Reviewer']);
    const withoutRoles = messages(product);

    // Assert
    expect(withRoles).toEqual([
      'Tour "start", field role: "Designer" is not one of the cover\'s roles: Developer, Reviewer.',
    ]);
    expect(withoutRoles).toEqual([]);
  });

  it('6 refuses a tour with no role in a manual with a role question', () => {
    // Arrange
    const product = productWith([STEP]);

    // Act
    const found = messages(product, ['Developer']);

    // Assert
    expect(found).toEqual([
      'Tour "start", field role: "" is not one of the cover\'s roles: Developer.',
    ]);
  });

  it('names the rule, tour, step and field on each refusal', () => {
    // Arrange
    const product = productWith([{ ...STEP, alt: '' }]);

    // Act
    const [refusal] = validateProduct(product, FEATURES);

    // Assert
    expect(refusal).toMatchObject({ rule: 1, tour: 'start', step: 1, field: 'alt' });
  });
});

describe('derived numbers', () => {
  it('ids a still by its tour and 1-based step', () => {
    // Arrange
    const tour = { slug: 'start' };

    // Act
    const id = stillId(tour, 2);

    // Assert
    expect(id).toBe('start/3');
  });

  it('numbers a callout by its 1-based position', () => {
    // Arrange
    const index = 0;

    // Act
    const number = calloutNumber(index);

    // Assert
    expect(number).toBe(1);
  });
});
