import { describe, expect, it } from 'vitest';

import {
  acceptanceValues,
  auditAcceptanceValues,
  auditScenarios,
  countScenarios,
} from '@/lib/collect/acceptance.ts';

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

describe('auditScenarios', () => {
  it('counts a Gherkin suite’s scenarios from its sources, not its files', () => {
    const scenarios = auditScenarios({ kind: 'gherkin', specs: 2, paths: ['features'] }, [
      FEATURE,
      FEATURE,
    ]);

    expect(scenarios).toBe(2 * countScenarios(FEATURE));
  });

  it('counts a Playwright or Cypress suite one scenario per spec file', () => {
    const scenarios = auditScenarios(
      { kind: 'cypress', specs: 5, paths: ['cypress/e2e'] },
      [FEATURE],
    );

    expect(scenarios).toBe(5);
  });
});

describe('auditAcceptanceValues', () => {
  const map = { apps: { web: 'apps/web', api: 'apps/api' } };

  it('gives every deployed app every scenario counted, with no feature named', () => {
    const values = auditAcceptanceValues(
      { kind: 'playwright', specs: 4, paths: ['e2e'] },
      4,
      map,
    );

    expect(values).toEqual({
      'apps/web': {
        dimension: 'acceptance',
        state: 'measured',
        scenarios: 4,
        features: [],
      },
      'apps/api': {
        dimension: 'acceptance',
        state: 'measured',
        scenarios: 4,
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
