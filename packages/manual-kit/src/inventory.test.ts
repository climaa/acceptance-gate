import { describe, expect, it } from 'vitest';
import { parseFeatureSource } from './gherkin';
import {
  blankProse,
  duplicates,
  keyDrift,
  outOfOrder,
  scenarioCountDrift,
  unpublishable,
  unreadParams,
} from './inventory';

const parse = (lines: readonly string[]) =>
  parseFeatureSource(lines.join('\n'), 'F.feature');

const TWO_SCENARIOS = parse([
  'Feature: Two',
  '  Scenario: One',
  '    When I act',
  '  Scenario: Another',
  '    When I act again',
]);

describe('duplicates', () => {
  it('finds nothing in distinct values', () => {
    // Arrange
    const slugs = ['console', 'report', 'sample'];

    // Act
    const found = duplicates(slugs);

    // Assert
    expect(found).toEqual([]);
  });

  it('names each repeated value once, in the order it was first seen', () => {
    // Arrange
    const titles = ['b', 'a', 'b', 'a', 'b', 'c'];

    // Act
    const found = duplicates(titles);

    // Assert
    expect(found).toEqual(['b', 'a']);
  });
});

describe('keyDrift', () => {
  it('reports nothing when both lists name the same keys, in any order', () => {
    // Arrange
    const have = ['sample', 'console', 'report'];

    // Act
    const drift = keyDrift(have, ['console', 'report', 'sample']);

    // Assert
    expect(drift).toEqual({ missing: [], extra: [] });
  });

  it('names a page with no entry and an entry with no page', () => {
    // Arrange
    const have = ['console', 'ghost', 'archived'];

    // Act
    const drift = keyDrift(have, ['report', 'console', 'sample']);

    // Assert
    expect(drift).toEqual({
      missing: ['report', 'sample'],
      extra: ['archived', 'ghost'],
    });
  });
});

describe('unpublishable', () => {
  it('passes a feature with a name and a scenario', () => {
    // Arrange: TWO_SCENARIOS above.

    // Act
    const problems = unpublishable(TWO_SCENARIOS);

    // Assert
    expect(problems).toEqual([]);
  });

  it('names both what a nameless, empty feature lacks', () => {
    // Arrange
    const empty = parse(['Feature:']);

    // Act
    const problems = unpublishable(empty);

    // Assert
    expect(problems).toEqual(['the Feature has no name', 'the Feature has no scenarios']);
  });
});

describe('scenarioCountDrift', () => {
  it('passes a feature that has exactly its pin', () => {
    // Arrange: TWO_SCENARIOS above.

    // Act
    const problems = scenarioCountDrift(2, TWO_SCENARIOS);

    // Assert
    expect(problems).toEqual([]);
  });

  it('names the feature, what it has and what it was pinned at', () => {
    // Arrange: TWO_SCENARIOS above.

    // Act
    const problems = scenarioCountDrift(3, TWO_SCENARIOS);

    // Assert
    expect(problems).toEqual(['"Two" has 2 scenarios, pinned at 3']);
  });
});

describe('blankProse', () => {
  it('passes prose with every paragraph written', () => {
    // Arrange
    const paragraphs = ['One.', 'Two.'];

    // Act
    const problems = blankProse(paragraphs);

    // Assert
    expect(problems).toEqual([]);
  });

  it('refuses a page with no paragraphs at all', () => {
    // Arrange
    const paragraphs: string[] = [];

    // Act
    const problems = blankProse(paragraphs);

    // Assert
    expect(problems).toEqual(['no paragraphs']);
  });

  it('names each paragraph left blank, counting from one', () => {
    // Arrange
    const paragraphs = ['One.', '   ', 'Three.', ''];

    // Act
    const problems = blankProse(paragraphs);

    // Assert
    expect(problems).toEqual(['paragraph 2 is blank', 'paragraph 4 is blank']);
  });
});

describe('outOfOrder', () => {
  it('passes needles shown in the order given', () => {
    // Arrange
    const text = 'first, then second, then third';

    // Act
    const missing = outOfOrder(text, ['first', 'second', 'third']);

    // Assert
    expect(missing).toEqual([]);
  });

  it('names a needle shown only before the one it follows', () => {
    // Arrange
    const text = 'second, then first';

    // Act
    const missing = outOfOrder(text, ['first', 'second']);

    // Assert
    expect(missing).toEqual(['second']);
  });

  it('names an absent needle without reporting every one after it', () => {
    // Arrange
    const text = 'first, then third';

    // Act
    const missing = outOfOrder(text, ['first', 'second', 'third']);

    // Assert
    expect(missing).toEqual(['second']);
  });

  it('needs a repeated needle shown twice', () => {
    // Arrange
    const text = 'I act';

    // Act
    const missing = outOfOrder(text, ['I act', 'I act']);

    // Assert
    expect(missing).toEqual(['I act']);
  });
});

describe('unreadParams', () => {
  it('passes an address with no query string', () => {
    // Arrange
    const href = 'https://console.example/';

    // Act
    const unread = unreadParams(href, []);

    // Assert
    expect(unread).toEqual([]);
  });

  it('names every parameter the surface does not read', () => {
    // Arrange
    const href = 'https://console.example/report/x?story=a&cn=1&mode=slider&utm=z';

    // Act
    const unread = unreadParams(href, ['story', 'mode']);

    // Assert
    expect(unread).toEqual(['cn', 'utm']);
  });
});
