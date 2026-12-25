import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFeatureSource } from './gherkin';

/**
 * The parser is proven against a fixture, never against a live suite file. Its
 * behaviour has to be checkable without a product requirement changing shape
 * underneath it — and the manual's `sync.test.ts` is where the live files are
 * the subject.
 */
const FIXTURE_LABEL = 'packages/manual-kit/src/fixtures/example.feature';

function parseFixture() {
  const source = readFileSync(
    new URL('./fixtures/example.feature', import.meta.url),
    'utf8',
  );

  return parseFeatureSource(source, FIXTURE_LABEL);
}

describe('parseFeatureSource', () => {
  it('reads the feature name and every scenario', () => {
    const feature = parseFixture();

    expect(feature.name).toBe('Example subject');
    expect(feature.scenarios).toHaveLength(2);
  });

  it('lifts Background steps out of the scenarios', () => {
    const feature = parseFixture();

    expect(feature.background).toEqual([
      { keyword: 'Given', keywordType: 'Context', text: 'the world is prepared' },
    ]);
    expect(feature.scenarios[0]?.steps[0]).toEqual({
      keyword: 'When',
      keywordType: 'Action',
      text: 'I do the thing',
    });
  });

  it('keeps what each keyword means, which the word alone does not say', () => {
    const feature = parseFixture();

    // The distinction the pages were throwing away: `And` and `But` are
    // Conjunction, so a renderer can tell a continuation from a fresh act — and
    // it never has to match 'Given'/'When'/'Then' as English strings.
    expect(feature.scenarios[0]?.steps.map((step) => step.keywordType)).toEqual([
      'Action',
      'Outcome',
      'Conjunction',
    ]);
    expect(feature.scenarios[1]?.steps.map((step) => step.keywordType)).toEqual([
      'Action',
      'Outcome',
      'Action',
      'Outcome',
      'Conjunction',
    ]);
  });

  it('keeps steps flat and in authored order, including a return to When', () => {
    const feature = parseFixture();

    // The shape that rules out grouping by keyword: acting resumes after
    // asserting, so a Given/When/Then bucketing would reorder the reader's steps.
    expect(feature.scenarios[1]?.steps.map((step) => step.keyword)).toEqual([
      'When',
      'Then',
      'When',
      'Then',
      'But',
    ]);
  });

  it('captures tags rather than discarding them', () => {
    const feature = parseFixture();

    expect(feature.scenarios[0]?.tags).toEqual([]);
    expect(feature.scenarios[1]?.tags).toEqual(['@desktop']);
  });
});

const TABLE_LABEL = 'packages/manual-kit/src/fixtures/with-a-table.feature';

function parseTableFixture() {
  const source = readFileSync(
    new URL('./fixtures/with-a-table.feature', import.meta.url),
    'utf8',
  );

  return parseFeatureSource(source, TABLE_LABEL);
}

describe('a DataTable', () => {
  it('is parsed as its first row for the header and the rest as rows', () => {
    // Arrange
    const feature = parseTableFixture();

    // Act
    const step = feature.scenarios[0]?.steps[0];

    // Assert
    expect(step?.table).toEqual({
      header: ['label', 'branch', 'stories'],
      rows: [
        ['main-2026-08-24', 'feat/links', '154'],
        ['main-2026-08-17', 'main', '106'],
      ],
    });
  });

  it('leaves a step without one carrying no table key at all', () => {
    // Arrange
    const feature = parseTableFixture();

    // Act
    const step = feature.scenarios[0]?.steps[1];

    // Assert
    expect(step && 'table' in step).toBe(false);
  });

  it('is refused with file and line when it has one row, a header over nothing', () => {
    // Arrange
    const source = [
      'Feature: F',
      '  Scenario: S',
      '    Given these sets',
      '      | label | branch |',
    ].join('\n');

    // Act
    const parse = () => parseFeatureSource(source, 'some/where.feature');

    // Assert
    expect(parse).toThrow(/some\/where\.feature:4 .*one row/);
  });

  it('is kept in a Background step as well', () => {
    // Arrange
    const source = [
      'Feature: F',
      '  Background:',
      '    Given these sets',
      '      | label |',
      '      | one   |',
      '  Scenario: S',
      '    When I act',
    ].join('\n');

    // Act
    const feature = parseFeatureSource(source, 'F.feature');

    // Assert
    expect(feature.background[0]?.table).toEqual({ header: ['label'], rows: [['one']] });
  });
});

describe('what the parse drops', () => {
  it('holds no description, Feature tag or comment, only what a page renders', () => {
    // Arrange
    const feature = parseTableFixture();

    // Act
    const text = JSON.stringify(feature);

    // Assert
    expect(Object.keys(feature).sort()).toEqual(['background', 'name', 'scenarios']);
    expect(Object.keys(feature.scenarios[0] ?? {}).sort()).toEqual([
      'name',
      'steps',
      'tags',
    ]);
    expect(text).not.toMatch(/description|comment|@console|@wip/i);
  });
});

describe('keyword meaning', () => {
  it('reports Unknown for the bullet keyword, which asserts nothing', () => {
    const source = ['Feature: F', '  Scenario: S', '    * I act'].join('\n');

    const step = parseFeatureSource(source, 'F.feature').scenarios[0]?.steps[0];

    expect(step?.keyword).toBe('*');
    expect(step?.keywordType).toBe('Unknown');
  });

  it('treats But as a continuation, exactly as And', () => {
    const source = [
      'Feature: F',
      '  Scenario: S',
      '    Given a thing',
      '    But not that',
    ].join('\n');

    const types = parseFeatureSource(source, 'F.feature').scenarios[0]?.steps.map(
      (step) => step.keywordType,
    );

    expect(types).toEqual(['Context', 'Conjunction']);
  });
});

describe('parseFeatureSource refuses what it cannot render', () => {
  it('throws on a Scenario Outline', () => {
    const source = [
      'Feature: F',
      '  Scenario Outline: Templated',
      '    When I use <thing>',
      '    Examples:',
      '      | thing |',
      '      | one   |',
    ].join('\n');

    expect(() => parseFeatureSource(source, 'F.feature')).toThrow(/Scenario Outline/);
  });

  it('throws on a DocString', () => {
    const source = [
      'Feature: F',
      '  Scenario: With a blob',
      '    When I send',
      '      """',
      '      body',
      '      """',
    ].join('\n');

    expect(() => parseFeatureSource(source, 'F.feature')).toThrow(/DocString/);
  });

  it('throws on a Rule', () => {
    const source = [
      'Feature: F',
      '  Rule: A rule',
      '    Scenario: Inside',
      '      When I act',
    ].join('\n');

    expect(() => parseFeatureSource(source, 'F.feature')).toThrow(/Rule/);
  });

  it('names the file and line of a Scenario Outline', () => {
    const source = [
      'Feature: F',
      '  Scenario Outline: Templated',
      '    When I use <thing>',
      '    Examples:',
      '      | thing |',
      '      | one   |',
    ].join('\n');

    expect(() => parseFeatureSource(source, 'some/where.feature')).toThrow(
      /some\/where\.feature:2 uses a Scenario Outline/,
    );
  });

  it('names the file and line of a DocString', () => {
    const source = [
      'Feature: F',
      '  Scenario: S',
      '    When I send',
      '      """',
      '      body',
      '      """',
    ].join('\n');

    expect(() => parseFeatureSource(source, 'some/where.feature')).toThrow(
      /some\/where\.feature:3 uses a DocString/,
    );
  });

  it('names the file and line of a Rule', () => {
    const source = [
      'Feature: F',
      '  Rule: A rule',
      '    Scenario: Inside',
      '      When I act',
    ].join('\n');

    expect(() => parseFeatureSource(source, 'some/where.feature')).toThrow(
      /some\/where\.feature:2 uses a Rule/,
    );
  });

  it('throws on a keyword another dialect spells', () => {
    const source = [
      '# language: fr',
      'Fonctionnalité: F',
      '  Scénario: S',
      '    Soit un monde',
    ].join('\n');

    expect(() => parseFeatureSource(source, 'F.feature')).toThrow(/the keyword "Soit"/);
  });

  it('throws on a file with no Feature at all', () => {
    expect(() => parseFeatureSource('# just a comment\n', 'empty.feature')).toThrow(
      /declares no Feature/,
    );
  });
});
