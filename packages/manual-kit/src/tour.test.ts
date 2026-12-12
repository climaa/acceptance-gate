import { describe, expect, it } from 'vitest';
import { parseFeatureSource } from './gherkin';
import { resolveStep, type AnchorSource } from './tour';

const CONSOLE = 'https://console.example/';

const SOURCE: AnchorSource = {
  featurePath: 'features/console.feature',
  feature: parseFeatureSource(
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

const STEP = {
  title: 'Open the console',
  anchor: { feature: 'visual-diff-console', scenario: 'The console lists the sets' },
  path: '/report/a__b?story=x&mode=slider',
  lede: 'Kept as authored.',
};

describe('resolveStep', () => {
  it('joins a step to the scenario it names, keeping what was authored', () => {
    // Arrange: STEP and SOURCE above.

    // Act
    const resolved = resolveStep(STEP, SOURCE, CONSOLE);

    // Assert
    expect(resolved.lede).toBe('Kept as authored.');
    expect(resolved.steps.map((step) => step.text)).toEqual([
      'two sets',
      'I open the console',
      'I see both',
    ]);
  });

  it('resolves the path against the console, query string and all', () => {
    // Arrange: STEP and SOURCE above.

    // Act
    const { href } = resolveStep(STEP, SOURCE, CONSOLE);

    // Assert
    expect(href).toBe('https://console.example/report/a__b?story=x&mode=slider');
  });

  it('refuses an anchor the feature no longer has, and lists what it does have', () => {
    // Arrange
    const renamed = {
      ...STEP,
      anchor: { ...STEP.anchor, scenario: 'A scenario nobody ever wrote' },
    };

    // Act
    const resolve = () => resolveStep(renamed, SOURCE, CONSOLE);

    // Assert
    expect(resolve).toThrowError(
      'Tour step "Open the console" anchors on the scenario "A scenario nobody ever wrote", ' +
        'which features/console.feature no longer has. Its scenarios are:\n' +
        '  - The console lists the sets\n' +
        '  - A link opens the modal',
    );
  });

  it('refuses a step whose feature has no source', () => {
    // Arrange
    const elsewhere = { ...STEP, anchor: { ...STEP.anchor, feature: 'gone' } };

    // Act
    const resolve = () => resolveStep(elsewhere, undefined, CONSOLE);

    // Assert
    expect(resolve).toThrowError(
      'Tour step "Open the console" anchors on the feature "gone", which has no source.',
    );
  });
});
