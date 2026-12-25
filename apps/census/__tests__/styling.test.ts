import { describe, expect, it } from 'vitest';

import {
  importantRules,
  stylingFindings,
  type StylingReport,
} from '@/lib/collect/styling.ts';

/** A checkout of these files. */
const checkout = (files: Record<string, string> = {}) => ({
  tracked: Object.keys(files),
  read: (path: string) => files[path],
});

const at = (path: string, line: number) => ({ path, line });

const classes = (...names: string[]): StylingReport => ({
  css_analytics: {
    files: [],
    unreferenced_css_classes: names.map((name) => ({ class: name, ...at('a.css', 3) })),
  },
});

describe('importantRules', () => {
  it('reads what a rule forces, and that it turns motion off', () => {
    // Arrange
    const css = [
      '/* { color: red !important; } */',
      '@media (prefers-reduced-motion: reduce) {',
      '  *,',
      '  *::before {',
      '    animation-duration: 0.01ms !important;',
      '    transition-duration: 0.01ms ! important',
      '  }',
      '}',
    ].join('\n');

    // Act
    const rules = importantRules(css);

    // Assert
    expect(rules).toEqual([
      {
        line: 3,
        properties: ['animation-duration', 'transition-duration'],
        reducedMotion: true,
      },
    ]);
  });

  it('is not misled by a string or a url that holds a brace or a semicolon', () => {
    // Arrange
    const css =
      '.a { content: "}"; background: url(data:image/png;base64,x); color: red !important; }\n.b { color: red; }';

    // Act
    const rules = importantRules(css);

    // Assert
    expect(rules).toEqual([{ line: 1, properties: ['color'], reducedMotion: false }]);
  });

  it('reads past a brace that closes nothing', () => {
    // Act
    const rules = importantRules('}\ncolor: red !important;\n.a { top: 0 !important }');

    // Assert
    expect(rules.map((r) => r.properties)).toEqual([['top']]);
  });
});

describe('stylingFindings', () => {
  it('keeps a raw value as it is written, its nearest token, and the doubt', () => {
    // Arrange
    const report: StylingReport = {
      styling_findings: [
        {
          code: 'css-token-drift',
          ...at('a.css', 71),
          value: 'font-size font-size: .875em',
          agent_disposition: 'verify-first',
          nearest_token: { name: '--text-sm', value: '.875rem' },
        },
        { code: 'css-token-drift', ...at('a.css', 9), value: 'color: #fff' },
      ],
    };

    // Act
    const { tokenDrift } = stylingFindings(report, checkout());

    // Assert
    expect(tokenDrift).toEqual([
      {
        ...at('a.css', 71),
        value: 'font-size: 0.875em',
        token: { name: '--text-sm', value: '0.875rem' },
        verify: true,
      },
      { ...at('a.css', 9), value: 'color: #fff' },
    ]);
  });

  it('keeps every place of a block, doubted where fallow doubts one of them', () => {
    // Arrange
    const places = [at('a.css', 1), at('b.css', 2)];
    const report: StylingReport = {
      styling_findings: [
        {
          code: 'css-duplicate-block',
          ...places[1]!,
          value: '4-declaration block repeated 2 times',
          agent_disposition: 'verify-first',
        },
      ],
      css_analytics: {
        files: [],
        duplicate_declaration_blocks: [
          { declaration_count: 4, occurrences: places },
          { declaration_count: 5, occurrences: [at('c.css', 3), at('d.css', 4)] },
        ],
      },
    };

    // Act
    const { duplicateBlocks } = stylingFindings(report, checkout());

    // Assert
    expect(duplicateBlocks).toEqual([
      { declarations: 4, places, verify: true },
      { declarations: 5, places: [at('c.css', 3), at('d.css', 4)] },
    ]);
  });

  it('reads how complex a selector is, and leaves out the !important density', () => {
    // Arrange
    const finding = { code: 'css-selector-complexity', ...at('a.css', 5) };
    const report: StylingReport = {
      styling_findings: [
        { ...finding, sub_kind: 'complex-selector', value: 'selector complexity 12' },
        { ...finding, sub_kind: 'important-density', value: '2 !important' },
      ],
    };

    // Act
    const { complexSelectors } = stylingFindings(report, checkout());

    // Assert
    expect(complexSelectors).toEqual([{ ...at('a.css', 5), complexity: 12 }]);
  });

  it('reads the forced declarations of the stylesheets that have some', () => {
    // Arrange
    const files = [
      { path: 'a.css', analytics: { important_declarations: 1 } },
      { path: 'b.css', analytics: { important_declarations: 0 } },
      { path: 'gone.css', analytics: { important_declarations: 1 } },
    ];
    const doubted = {
      code: 'css-selector-complexity',
      sub_kind: 'important-density',
      ...at('a.css', 1),
      value: '1 !important',
      agent_disposition: 'verify-first',
    };

    // Act
    const { important } = stylingFindings(
      { styling_findings: [doubted], css_analytics: { files } },
      checkout({ 'a.css': '.a { top: 0 !important; }', 'b.css': '.b { top: 0 }' }),
    );

    // Assert
    expect(important).toEqual([{ ...at('a.css', 1), properties: ['top'], verify: true }]);
  });

  it('names the file that builds a class, by the longest start of its name', () => {
    // Arrange
    const sources = checkout({
      'Meter.test.tsx': 'expect(`meter--${hue}`)',
      'Wide.tsx': 'clsx(`meter-${size}`)',
      'Meter.tsx': 'clsx(`meter--${hue}`)',
      'Old.jsx': "'tab__' + name",
    });

    // Act
    const { unusedClasses } = stylingFindings(
      classes('meter--red', 'tab__on', 'plain'),
      sources,
    );

    // Assert
    expect(unusedClasses).toEqual([
      { name: 'meter--red', ...at('a.css', 3), builtIn: 'Meter.tsx' },
      { name: 'tab__on', ...at('a.css', 3), builtIn: 'Old.jsx' },
      { name: 'plain', ...at('a.css', 3) },
    ]);
  });

  it('is empty lists for a report with nothing found', () => {
    // Act
    const found = stylingFindings({}, checkout());

    // Assert
    expect(Object.values(found).flat()).toEqual([]);
  });
});
