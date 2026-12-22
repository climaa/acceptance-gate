import { describe, expect, it } from 'vitest';

import type { RepositoryHealth, StylingFindings } from '@/lib/measurement.ts';
import { stylingView } from '@/lib/styling-view.ts';
import { sample } from './sample';

const NONE: StylingFindings = {
  tokenDrift: [],
  duplicateBlocks: [],
  complexSelectors: [],
  important: [],
  unusedClasses: [],
};

type Styling = NonNullable<RepositoryHealth['styling']>;

/** The view of a repository with these findings, its counts to match. */
function viewOf(found: Partial<StylingFindings>, over: Partial<Styling> = {}) {
  const findings = { ...NONE, ...found };
  const styling: Styling = {
    score: 96,
    grade: 'A',
    tokenDrift: findings.tokenDrift.length,
    duplicateBlocks: findings.duplicateBlocks.length,
    complexSelectors: findings.complexSelectors.length,
    important: findings.important.flatMap((i) => i.properties).length,
    unusedClasses: findings.unusedClasses.length,
    findings,
    ...over,
  };
  return stylingView({ health: { ...sample().measurement.health, styling } })!;
}

const places = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ path: `${i}.css`, line: i + 1 }));
const block = (n: number) => ({ declarations: 4, places: places(n) });
const selector = (path: string, complexity: number, line = 1) => ({
  path,
  line,
  complexity,
});
const MOTION = {
  path: 'a.css',
  line: 3,
  properties: ['animation-duration', 'transition-duration'],
  reducedMotion: true,
};

describe('stylingView priorities', () => {
  it.each([
    ['a block written twice', { duplicateBlocks: [block(2)] }, 'low'],
    ['a block written three times', { duplicateBlocks: [block(3)] }, 'medium'],
    [
      'a block fallow doubts',
      { duplicateBlocks: [{ ...block(7), verify: true }] },
      'verify',
    ],
    ['a selector at 9', { complexSelectors: [selector('a.css', 9)] }, 'low'],
    ['a selector at 10', { complexSelectors: [selector('a.css', 10)] }, 'medium'],
    ['a rule that turns motion off', { important: [MOTION] }, 'verify'],
    [
      'any other forced declaration',
      { important: [{ path: 'a.css', line: 1, properties: ['top'] }] },
      'low',
    ],
    [
      'a raw value fallow is sure of',
      { tokenDrift: [{ path: 'a.css', line: 1, value: 'color: #fff' }] },
      'low',
    ],
    [
      'an unused class',
      { unusedClasses: [{ path: 'a.css', line: 1, name: 'old' }] },
      'verify',
    ],
  ] satisfies [string, Partial<StylingFindings>, string][])(
    'reads %s as %s',
    (_, found, priority) => {
      // Act
      const { split } = viewOf(found);

      // Assert
      expect(Object.entries(split!).filter(([, n]) => n > 0)[0]![0]).toBe(priority);
    },
  );
});

describe('stylingView items', () => {
  it('rows the selectors of a stylesheet once a priority, the most first', () => {
    // Act
    const { groups } = viewOf({
      complexSelectors: [
        selector('a.css', 5, 1),
        selector('b.css', 6, 2),
        selector('b.css', 8, 3),
        selector('b.css', 12, 4),
      ],
    }).kinds['complex-selectors'];

    // Assert
    expect(
      groups.map((g) => [g.priority, g.items.map((i) => [i.name, i.detail, i.count])]),
    ).toEqual([
      ['medium', [['b.css', '1 selector · complexity 12', 1]]],
      [
        'low',
        [
          ['b.css', '2 selectors · complexity up to 8', 2],
          ['a.css', '1 selector · complexity 5', 1],
        ],
      ],
    ]);
    expect(groups[1]!.items[0]!.prompt).toMatch(
      /^\/sc:improve b\.css --type maintainability --safe simplify b\.css \(lines 2, 3\): /,
    );
  });

  it('says how often a block is written, and prompts for every place', () => {
    // Act
    const { groups } = viewOf({ duplicateBlocks: [block(3), block(2)] }).kinds[
      'duplicate-blocks'
    ];
    const items = groups.flatMap((g) => g.items);

    // Assert
    expect(items.map((i) => [i.name, i.detail])).toEqual([
      ['4 declarations, 3 times', '0.css:1 and 2 more'],
      ['4 declarations, twice', '0.css:1 and 1 more'],
    ]);
    expect(items[0]!.prompt).toContain('(0.css:1, 1.css:2, 2.css:3)');
  });

  it('puts a raw value beside its nearest token', () => {
    // Act
    const { groups } = viewOf({
      tokenDrift: [
        {
          path: 'a.css',
          line: 7,
          value: 'font-size: 0.875em',
          token: { name: '--text-sm', value: '0.875rem' },
          verify: true,
        },
      ],
    }).kinds['token-drift'];

    // Assert
    expect(groups[0]!.items[0]).toMatchObject({
      name: 'font-size: 0.875em',
      detail: 'a.css:7 · nearest is --text-sm, 0.875rem',
    });
  });

  it('says which file builds an unused class, by its name on the row', () => {
    // Act
    const { groups, lead } = viewOf({
      unusedClasses: [
        { path: 'a.css', line: 1, name: 'm--red', builtIn: 'src/Meter.tsx' },
        { path: 'a.css', line: 2, name: 'old' },
      ],
    }).kinds['unused-classes'];
    const [built, old] = groups[0]!.items;

    // Assert
    expect(built!.detail).toBe('a.css:1 · its name is built in Meter.tsx');
    expect(built!.prompt).toContain('built in src/Meter.tsx');
    expect(old!.detail).toBe('a.css:2 · no file names it');
    expect(lead).toBe(
      '2 classes no file names whole. Code builds the name of 1, so check before you delete a rule.',
    );
  });
});

describe('stylingView leads', () => {
  const PENALTIES = [
    { name: 'duplication', points: 2.8 },
    { name: 'dead surface', points: 1 },
    { name: 'structural', points: 0 },
  ];

  it('starts with the blocks written most, and what they cost', () => {
    // Act
    const view = viewOf(
      { duplicateBlocks: [block(3), block(2)] },
      { penalties: PENALTIES },
    );

    // Assert
    expect(view.lead).toBe(
      '2 findings across the repository. Start with the 1 block written three times or more: duplication costs the score 2.8 points.',
    );
    expect(view.kinds['duplicate-blocks'].lead).toBe(
      '2 blocks of declarations written more than once. Start with the 1 written three times or more: duplication is what costs the score most.',
    );
  });

  it('claims no cost where the measurement recorded none', () => {
    // Act
    const view = viewOf({
      duplicateBlocks: [block(3)],
      complexSelectors: [selector('a.css', 5)],
    });

    // Assert
    expect(view.lead).toMatch(/written three times or more\.$/);
    expect(view.kinds['duplicate-blocks'].lead).toMatch(/three times or more\.$/);
    expect(view.kinds['complex-selectors'].lead).toBe(
      "1 selector over fallow's complexity, in 1 file.",
    );
  });

  it.each([
    [['a.css', 'a.css'], ' All 2 most complex sit in one file.'],
    [['a.css', 'a.css', 'b.css'], ' 2 of the 3 most complex sit in one file.'],
    [['a.css', 'b.css'], ''],
  ])('says where the most complex of %o are', (paths, where) => {
    // Act
    const { lead } = viewOf(
      { complexSelectors: paths.map((path, i) => selector(path, 11, i)) },
      { penalties: PENALTIES },
    ).kinds['complex-selectors'];

    // Assert
    expect(lead.endsWith(`They cost the score nothing today.${where}`)).toBe(true);
  });

  it.each([
    [[MOTION], ' All in one rule that turns motion off for readers who ask for it.'],
    [[MOTION, MOTION], ' All in rules that turn motion off for readers who ask for it.'],
    [[MOTION, { path: 'b.css', line: 1, properties: ['top'] }], ''],
  ])('says when the forced declarations belong there', (important, why) => {
    // Act
    const { lead } = viewOf({ important }).kinds.important;

    // Assert
    expect(lead.replace(/^[^.]*\./, '')).toBe(why);
  });

  it.each([
    [{ builtIn: 'a.tsx' }, 'Code builds the name of every one, so check'],
    [{}, 'Check each one before you delete its rule.'],
  ])('asks to check a class first, built with %o', (built, words) => {
    // Act
    const { lead } = viewOf({
      unusedClasses: [{ path: 'a.css', line: 1, name: 'm--red', ...built }],
    }).kinds['unused-classes'];

    // Assert
    expect(lead).toContain(words);
  });

  it('says so of a repository with nothing to tidy', () => {
    // Act
    const view = viewOf({});

    // Assert
    expect(view.lead).toBe('Nothing to tidy: the CSS keeps to the design tokens.');
    expect(view.kinds.important.lead).toBe('No !important.');
  });
});

describe('stylingView without paths or styling', () => {
  it('keeps the counts, and leaves out a kind an older measurement never counted', () => {
    // Act
    const view = viewOf(
      {},
      { findings: undefined, important: 2, unusedClasses: undefined },
    );

    // Assert
    expect(view.split).toBeNull();
    expect(view.lead).toBe('2 findings across the repository.');
    expect(view.kinds.important.lead).toBe('2 declarations that force a win.');
    expect(view.rows.map((r) => r.kind)).not.toContain('unused-classes');
    expect(view.rows.every((r) => r.href === undefined)).toBe(true);
  });

  it('is nothing where fallow had no CSS to score', () => {
    // Act
    const view = stylingView({
      health: { ...sample().measurement.health, styling: undefined },
    });

    // Assert
    expect(view).toBeNull();
  });
});
