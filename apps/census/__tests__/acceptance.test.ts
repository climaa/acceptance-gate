import { describe, expect, it } from 'vitest';

import {
  acceptanceValues,
  auditAcceptanceValues,
  auditSuiteCount,
  countScenarios,
  scenarioTags,
  specFilesCounted,
} from '@/lib/collect/acceptance.ts';
import type { DiscoveredAcceptance } from '@/lib/discover.ts';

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
    const count = countScenarios(FEATURE);

    expect(count).toBe(4);
  });

  it('counts scenarios inside a Rule', () => {
    const text = `Feature: F\n  Rule: R\n    Scenario: one\n      Given x\n    Scenario: two\n      Given y\n`;

    const count = countScenarios(text);

    expect(count).toBe(2);
  });

  it('counts a Background as no scenario', () => {
    const text = `Feature: F\n  Background:\n    Given x\n  Scenario: one\n    Given y\n`;

    const count = countScenarios(text);

    expect(count).toBe(1);
  });
});

describe('acceptanceValues', () => {
  const counts = { smoke: 1, about: 1, 'visual-diff-shot': 7, 'blog-content': 2 };

  it('gives each deployed app the scenarios of the features that visit it', () => {
    const values = acceptanceValues(counts);

    expect(values['apps/blog']).toEqual({
      dimension: 'acceptance',
      state: 'measured',
      scenarios: 2,
      features: ['about', 'smoke'],
    });
  });

  it('never counts a local feature towards a visit', () => {
    const values = acceptanceValues({ 'blog-content': 2 });

    expect(values['apps/blog']).toMatchObject({ scenarios: 0, features: [] });
  });

  it('measures an app no feature visits as zero, which is the gap', () => {
    const values = acceptanceValues(counts);

    expect(values['apps/manual']).toMatchObject({ state: 'measured', scenarios: 0 });
  });

  it('measures every deployed app, and only those', () => {
    const values = acceptanceValues(counts);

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
    expect(countScenarios('')).toBe(0);
  });
});

describe('auditSuiteCount', () => {
  it('counts a Gherkin suite’s scenarios from its sources, not its files', () => {
    const count = auditSuiteCount({ kind: 'gherkin', specs: 2, paths: ['features'] }, [
      FEATURE,
      FEATURE,
    ]);

    expect(count).toBe(2 * countScenarios(FEATURE));
  });

  it('counts a Playwright or Cypress suite by its spec files', () => {
    const count = auditSuiteCount({ kind: 'cypress', specs: 5, paths: ['cypress/e2e'] }, [
      FEATURE,
    ]);

    expect(count).toBe(5);
  });
});

describe('specFilesCounted', () => {
  it('names a Playwright suite’s level-1 count as spec files, never scenarios, for the repository', () => {
    const words = specFilesCounted({ kind: 'playwright', specs: 6, paths: ['tests'] });

    expect(words).toBe(
      '6 Playwright spec files, counted for the repository: level 1 counts files, not scenarios, and ties none to one app',
    );
    expect(words).not.toMatch(/\d+ scenarios?/);
  });

  it('says one spec file in the singular', () => {
    const words = specFilesCounted({ kind: 'cypress', specs: 1, paths: ['cypress'] });

    expect(words).toMatch(/^1 Cypress spec file,/);
  });

  it.each(['gherkin', 'none'] as const)('says nothing of a %s suite', (kind) => {
    expect(specFilesCounted({ kind, specs: 1, paths: [] })).toBeUndefined();
  });
});

describe('auditAcceptanceValues', () => {
  const map = { apps: { web: 'apps/web', api: 'apps/api' } };

  it('credits neither of two deployed apps with a Playwright suite’s spec files', () => {
    const suite: DiscoveredAcceptance = {
      kind: 'playwright',
      specs: 6,
      paths: ['frontend/tests'],
    };

    const values = auditAcceptanceValues(suite, 6, map);

    const shown = {
      dimension: 'acceptance',
      state: 'unmeasured',
      reason: specFilesCounted(suite),
    };
    expect(values).toEqual({ 'apps/web': shown, 'apps/api': shown });
  });

  it('gives every deployed app a Gherkin suite’s scenarios, as before', () => {
    const values = auditAcceptanceValues(
      { kind: 'gherkin', specs: 4, paths: ['features'] },
      7,
      map,
    );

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
    const values = auditAcceptanceValues(
      { kind: 'gherkin', specs: 1, paths: [] },
      0,
      map,
    );

    expect(values['apps/web']).toMatchObject({ state: 'measured', scenarios: 0 });
  });

  it('leaves every deployed app unmeasured when the repository has no acceptance suite', () => {
    const values = auditAcceptanceValues({ kind: 'none', specs: 0, paths: [] }, 0, map);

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
