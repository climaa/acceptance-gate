import { describe, expect, it } from 'vitest';
import { parseFeatureSource, type ManualFeature } from './gherkin';
import { calloutNumber, stillId, type Product, type TourStep } from './product';
import { validateProduct } from './validate';

const FEATURES: Readonly<Record<string, ManualFeature>> = {
  console: parseFeatureSource(
    [
      'Feature: Console',
      '  Scenario: The console lists the sets',
      '    Given two sets',
      '    When I open the console',
      '    Then I see both',
      '  Scenario: A link opens the modal',
      '    When I follow a link',
      '    Then the modal is open',
    ].join('\n'),
    'features/console.feature',
  ),
};

const STEP: TourStep<'console'> = {
  title: 'Open the console',
  lede: 'It opens on the sets.',
  slug: 'console',
  scenario: 'The console lists the sets',
  steps: { from: 2, to: 3 },
  path: '/?mode=compare',
  action: 'See the sets',
  alt: 'The console, listing two sets.',
  callouts: [
    { target: 'role=table[name="Sets"]', label: 'The sets', narration: 'Every set.' },
    { target: 'role=button[name="Compare"]', label: 'Compare', narration: 'Ask here.' },
  ],
};

const UNLINKED: TourStep<'console'> = {
  title: 'Follow a link',
  lede: 'Links restore the modal.',
  slug: 'console',
  scenario: 'A link opens the modal',
  callouts: [],
};

function productWith(
  ...steps: TourStep<'console'>[]
): Product<'fixture', 'console', 'start'> {
  return {
    slug: 'fixture',
    liveUrl: 'https://console.example',
    asks: ['cn'],
    pages: [
      {
        slug: 'console',
        featurePath: 'features/console.feature',
        title: 'Console',
        expectedScenarios: 2,
      },
    ],
    tours: [{ slug: 'start', title: 'Start here', lede: 'A walk.', steps }],
  };
}

/** Every message, which is what a failing build prints. */
const messages = (product: Product) =>
  validateProduct(product, FEATURES).map((refusal) => refusal.message);

describe('validateProduct', () => {
  it('passes a valid product', () => {
    // Arrange
    const product = productWith(STEP, UNLINKED);

    // Act
    const refusals = validateProduct(product, FEATURES);

    // Assert
    expect(refusals).toEqual([]);
  });

  it('1 refuses a step whose page the product does not publish', () => {
    // Arrange
    const product = productWith(STEP, { ...UNLINKED, slug: 'gone' as 'console' });

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 2 "Follow a link", field slug: names the page "gone", ' +
        'which the product does not publish.',
    ]);
  });

  it('2 refuses an anchor the feature does not have, listing the scenarios it does', () => {
    // Arrange
    const product = productWith({ ...STEP, scenario: 'A scenario nobody wrote' });

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field scenario: anchors on "A scenario nobody wrote", ' +
        'which features/console.feature does not have. Its scenarios are:\n' +
        '  - The console lists the sets\n' +
        '  - A link opens the modal',
    ]);
  });

  it('3 refuses a step range outside the anchoring scenario', () => {
    // Arrange
    const product = productWith({ ...STEP, steps: { from: 3, to: 4 } });

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field steps: 3–4 is not a run of ' +
        '"The console lists the sets", which has 3 steps.',
    ]);
  });

  it('4 refuses a path that leaves the product or carries an ask', () => {
    // Arrange
    const product = productWith(
      { ...STEP, path: '/?mode=compare&cn=1' },
      { ...STEP, title: 'Elsewhere', path: 'https://other.example/' },
    );

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field path: carries the ask "cn", ' +
        "a press that already happened in somebody else's tab.",
      'Tour "start", step 2 "Elsewhere", field path: "https://other.example/" is not ' +
        'an address relative to https://console.example.',
    ]);
  });

  it('5 refuses a still with no callouts, and a callout left blank', () => {
    // Arrange
    const product = productWith(
      { ...STEP, callouts: [] },
      { ...STEP, title: 'Blank', callouts: [{ ...STEP.callouts[0]!, label: ' ' }] },
    );

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field callouts: the step has a path, ' +
        'so its still needs at least one callout.',
      'Tour "start", step 2 "Blank", field callouts[1].label: is blank.',
    ]);
  });

  it('5 refuses callouts on a step with no still, and two callouts on one target', () => {
    // Arrange
    const product = productWith(
      { ...UNLINKED, callouts: STEP.callouts },
      { ...STEP, title: 'Twice', callouts: [STEP.callouts[0]!, STEP.callouts[0]!] },
    );

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Follow a link", field callouts: the step has no path, ' +
        'so it has no still to set them on.',
      'Tour "start", step 2 "Twice", field callouts[2].target: ' +
        '"role=table[name="Sets"]" is already callout 1\'s.',
    ]);
  });

  it('6 refuses a still with no alternative text', () => {
    // Arrange
    const { alt: _alt, ...withoutAlt } = STEP;
    const product = productWith(withoutAlt, { ...STEP, title: 'Blank alt', alt: '' });

    // Act
    const found = messages(product);

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console", field alt: the step has a still, which needs alternative text.',
      'Tour "start", step 2 "Blank alt", field alt: the step has a still, which needs alternative text.',
    ]);
  });

  it('names the rule, tour, step and field on each refusal', () => {
    // Arrange
    const product = productWith({ ...STEP, alt: undefined });

    // Act
    const [refusal] = validateProduct(product, FEATURES);

    // Assert
    expect(refusal).toMatchObject({ rule: 6, tour: 'start', step: 1, field: 'alt' });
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
