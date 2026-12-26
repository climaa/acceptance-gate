import { describe, expect, it } from 'vitest';

import {
  acceptanceValues,
  auditAcceptanceValues,
  auditSuiteCount,
  countScenarios,
  scenariosOf,
  scenarioTags,
  specFilesCounted,
} from '@/lib/collect/acceptance.ts';
import type { DiscoveredAcceptance } from '@/lib/discover.ts';
import { FEATURE_MAP } from '@/lib/features.ts';

const FEATURE = `Feature: Blog
  Scenario: The home lists posts
    Given the blog is open
    Then posts are listed

  Scenario Outline: A preview shows its card
    Given a link to <url>
    Then a card appears

    Examples:
      | url |
      | a   |
      | b   |

    Examples: more
      | url |
      | c   |
`;

describe('countScenarios', () => {
  it('counts a scenario once and an outline once per example row', () => {
    // Act
    const count = countScenarios(FEATURE);

    // Assert
    expect(count).toBe(4);
  });

  it('counts scenarios inside a Rule', () => {
    // Arrange
    const text = `Feature: F\n  Rule: R\n    Scenario: one\n      Given x\n    Scenario: two\n      Given y\n`;

    // Act
    const count = countScenarios(text);

    // Assert
    expect(count).toBe(2);
  });

  it('counts a Background as no scenario', () => {
    // Arrange
    const text = `Feature: F\n  Background:\n    Given x\n  Scenario: one\n    Given y\n`;

    // Act
    const count = countScenarios(text);

    // Assert
    expect(count).toBe(1);
  });
});

describe('acceptanceValues', () => {
  const counts = { smoke: 1, about: 1, 'visual-diff-shot': 7, 'blog-content': 2 };

  it('gives each deployed app the scenarios of the features that visit it', () => {
    // Act
    const values = acceptanceValues(counts);

    // Assert
    expect(values['apps/blog']).toEqual({
      dimension: 'acceptance',
      state: 'measured',
      scenarios: 2,
      features: ['about', 'smoke'],
    });
  });

  it('never counts a local feature towards a visit', () => {
    // Act
    const values = acceptanceValues({ 'blog-content': 2 });

    // Assert
    expect(values['apps/blog']).toMatchObject({ scenarios: 0, features: [] });
  });

  it('measures an app no feature visits as zero, which is the gap', () => {
    // Act
    const values = acceptanceValues(counts);

    // Assert
    expect(values['apps/manual']).toMatchObject({ state: 'measured', scenarios: 0 });
  });

  it('measures every deployed app, and only those', () => {
    // Act
    const values = acceptanceValues(counts);

    // Assert
    expect(Object.keys(values).sort()).toEqual([
      'apps/blog',
      'apps/census',
      'apps/manual',
      'apps/storybook',
      'apps/visual-diff-ui',
    ]);
  });
});

describe('countScenarios on an empty file', () => {
  it('counts nothing in a file with no Feature', () => {
    // Arrange & Act & Assert
    expect(countScenarios('')).toBe(0);
  });
});

describe('auditSuiteCount', () => {
  it('counts a Gherkin suite’s scenarios from its sources, not its files', () => {
    // Act
    const count = auditSuiteCount({ kind: 'gherkin', specs: 2, paths: ['features'] }, [
      FEATURE,
      FEATURE,
    ]);

    // Assert
    expect(count).toBe(2 * countScenarios(FEATURE));
  });

  it('counts a Playwright or Cypress suite by its spec files', () => {
    // Act
    const count = auditSuiteCount({ kind: 'cypress', specs: 5, paths: ['cypress/e2e'] }, [
      FEATURE,
    ]);

    // Assert
    expect(count).toBe(5);
  });
});

describe('specFilesCounted', () => {
  it('names a Playwright suite’s level-1 count as spec files, never scenarios, for the repository', () => {
    // Act
    const words = specFilesCounted({ kind: 'playwright', specs: 6, paths: ['tests'] });

    // Assert
    expect(words).toBe(
      '6 Playwright spec files, counted for the repository: level 1 counts files, not scenarios, and ties none to one app',
    );
    expect(words).not.toMatch(/\d+ scenarios?/);
  });

  it('says one spec file in the singular', () => {
    // Act
    const words = specFilesCounted({ kind: 'cypress', specs: 1, paths: ['cypress'] });

    // Assert
    expect(words).toMatch(/^1 Cypress spec file,/);
  });

  it.each(['gherkin', 'none'] as const)('says nothing of a %s suite', (kind) => {
    // Arrange & Act & Assert
    expect(specFilesCounted({ kind, specs: 1, paths: [] })).toBeUndefined();
  });
});

describe('auditAcceptanceValues', () => {
  const map = { apps: { web: 'apps/web', api: 'apps/api' } };

  it('credits neither of two deployed apps with a Playwright suite’s spec files', () => {
    // Arrange
    const suite: DiscoveredAcceptance = {
      kind: 'playwright',
      specs: 6,
      paths: ['frontend/tests'],
    };

    const values = auditAcceptanceValues(suite, 6, map);

    // Act
    const shown = {
      dimension: 'acceptance',
      state: 'unmeasured',
      reason: specFilesCounted(suite),
    };

    // Assert
    expect(values).toEqual({ 'apps/web': shown, 'apps/api': shown });
  });

  it('gives every deployed app a Gherkin suite’s scenarios, as before', () => {
    // Act
    const values = auditAcceptanceValues(
      { kind: 'gherkin', specs: 4, paths: ['features'] },
      7,
      map,
    );

    // Assert
    expect(values).toEqual({
      'apps/web': {
        dimension: 'acceptance',
        state: 'measured',
        scenarios: 7,
        features: [],
      },
      'apps/api': {
        dimension: 'acceptance',
        state: 'measured',
        scenarios: 7,
        features: [],
      },
    });
  });

  it('measures zero, which is the gap, when the suite holds no scenario', () => {
    // Act
    const values = auditAcceptanceValues(
      { kind: 'gherkin', specs: 1, paths: [] },
      0,
      map,
    );

    // Assert
    expect(values['apps/web']).toMatchObject({ state: 'measured', scenarios: 0 });
  });

  it('leaves every deployed app unmeasured when the repository has no acceptance suite', () => {
    // Act
    const values = auditAcceptanceValues({ kind: 'none', specs: 0, paths: [] }, 0, map);

    // Assert
    expect(values['apps/api']).toEqual({
      dimension: 'acceptance',
      state: 'unmeasured',
      reason: 'No acceptance suite',
    });
  });
});

describe('scenarioTags', () => {
  it('gives each scenario its feature’s tags, its rule’s, its own and its examples’', () => {
    // Arrange
    const text = [
      '@core',
      'Feature: Tags',
      '  Background:',
      '    Given a start',
      '  @web',
      '  Scenario: one',
      '    Then it holds',
      '  @api',
      '  Rule: a rule',
      '    Scenario: two',
      '      Then it holds',
      '    @mobile',
      '    Scenario Outline: three',
      '      Then <x>',
      '      @slow',
      '      Examples:',
      '        | x |',
      '        | 1 |',
      '        | 2 |',
      '      Examples:',
      '        | x |',
      '        | 3 |',
    ].join('\n');

    // Act
    const tags = scenarioTags(text);

    // Assert
    expect(tags).toEqual([
      ['@core', '@web'],
      ['@core', '@api'],
      ['@core', '@api', '@mobile', '@slow'],
      ['@core', '@api', '@mobile', '@slow'],
      ['@core', '@api', '@mobile'],
    ]);
    expect(countScenarios(text)).toBe(5);
  });

  it('is empty for a file with no feature', () => {
    // Act
    const tags = scenarioTags('');

    // Assert
    expect(tags).toEqual([]);
  });
});

describe('scenariosOf', () => {
  it('names each scenario, an outline once per row under its own name', () => {
    // Arrange
    const text = [
      'Feature: Names',
      '  Scenario: one',
      '    Then it holds',
      '  @slow',
      '  Scenario Outline: many',
      '    Then <x>',
      '    Examples:',
      '      | x |',
      '      | 1 |',
      '      | 2 |',
    ].join('\n');

    // Act
    const scenarios = scenariosOf(text);

    // Assert
    expect(scenarios).toEqual([
      { name: 'one', tags: [] },
      { name: 'many', tags: ['@slow'] },
      { name: 'many', tags: ['@slow'] },
    ]);
  });
});

describe('acceptanceValues with scenarios no lane runs', () => {
  const map = {
    ...FEATURE_MAP,
    apps: { web: 'apps/web', api: 'apps/api' },
    features: { plan: 'web', sync: 'web', rules: 'api' },
    localFeatures: [],
  };

  it('keeps them with the app their feature visits, by file, and with no other', () => {
    // Arrange
    const notRun = [
      { file: 'e2e/features/b/sync.feature', scenarios: ['later'] },
      { file: 'e2e/features/a/plan.feature', scenarios: ['one', 'two'] },
      { file: 'e2e/features/a/orphan.feature', scenarios: ['lost'] },
    ];

    // Act
    const values = acceptanceValues({ plan: 3, sync: 0, rules: 1 }, map, notRun);

    // Assert
    expect(values['apps/web']).toMatchObject({
      scenarios: 3,
      notRun: [
        { file: 'e2e/features/a/plan.feature', scenarios: ['one', 'two'] },
        { file: 'e2e/features/b/sync.feature', scenarios: ['later'] },
      ],
    });
    expect(values['apps/api']).not.toHaveProperty('notRun');
  });
});
