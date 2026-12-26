/**
 * The token contract, held to a small package of its own: once with sheets that keep
 * every rule, then each rule with a sheet that breaks it. `ui-extend` runs the contract
 * over the real sheets, where a rule that stopped finding anything would pass unseen.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import {
  colourLiteralIn,
  contrastRatio,
  flatten,
  parseColour,
} from '../contracts/colour';
import {
  boundFontFiles,
  colourLiterals,
  familyLiterals,
  missingFontFiles,
  orphanFontFiles,
  orphanSteps,
  rawStepEscapes,
  systemFamiliesIn,
  undeclaredVariables,
  unhostedWeights,
  unknownThemeBlocks,
  unremappedRoles,
  weightsWithNoFace,
} from '../contracts/token-rules';
import { readTokenSheets } from '../contracts/token-sheets';
import { tokenContract } from '../contracts/tokens';

const ROOT = mkdtempSync(join(tmpdir(), 'gate-token-contract-'));

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

const TOKENS = `
:root {
  --c-ink: #111;
  --c-paper: #fff;
  --color-bg: var(--c-paper);
  --color-bg-subtle: var(--c-paper);
  --color-bg-muted: var(--c-paper);
  --color-text: var(--c-ink);
  --color-text-muted: var(--c-ink);
  --color-text-inverted: var(--c-paper);
  --color-accent: var(--c-ink);
  --color-focus-ring: var(--c-ink);
  --color-success-fg: var(--c-ink);
  --color-success-surface: var(--c-paper);
  --color-warning-fg: var(--c-ink);
  --color-warning-surface: var(--c-paper);
  --color-danger-fg: var(--c-ink);
  --color-danger-surface: var(--c-paper);
  --color-danger-solid: var(--c-ink); /* theme-invariant */
  --color-on-danger-solid: var(--c-paper); /* theme-invariant */
  --color-code-fg: var(--c-ink);
  --color-code-bg: var(--c-paper);
  --color-faint: #eee;
  --font-sans: 'Hosted', sans-serif;
  --weight-regular: 400;
}
`;

const DARK = `
[data-theme='dark'] {
  --color-bg: var(--c-ink);
  --color-bg-subtle: var(--c-ink);
  --color-bg-muted: var(--c-ink);
  --color-text: var(--c-paper);
  --color-text-muted: var(--c-paper);
  --color-text-inverted: var(--c-ink);
  --color-accent: var(--c-paper);
  --color-focus-ring: var(--c-paper);
  --color-success-fg: var(--c-paper);
  --color-success-surface: var(--c-ink);
  --color-warning-fg: var(--c-paper);
  --color-warning-surface: var(--c-ink);
  --color-danger-fg: var(--c-paper);
  --color-danger-surface: var(--c-ink);
  --color-code-fg: var(--c-paper);
  --color-code-bg: var(--c-ink);
  --color-faint: #222;
}
`;

const FONTS = `
@font-face {
  font-family: 'Hosted';
  font-weight: 400;
  font-display: block;
  src: url('./fonts/hosted-400.woff2') format('woff2');
  unicode-range: U+0000-00FF;
}
`;

const SOUND: Record<string, string> = {
  'extend/tokens.css': TOKENS + DARK,
  'extend/fonts.css': FONTS,
  'extend/styles.css': "@import './fonts.css';",
  'extend/fonts/hosted-400.woff2': '',
  'extend/fonts/hosted-LICENCE.txt': '',
  'core/Card.css':
    '.card { color: var(--color-text); font-weight: var(--weight-regular); }',
  'core/Card.tsx': "export const Card = () => <i style={{ '--share': 1 }} />;",
};

/** A package on disk: the sound one, with the files a case replaces or adds. */
const packageWith = (files: Record<string, string> = {}) => {
  const dir = mkdtempSync(join(ROOT, 'package-'));
  for (const [path, content] of Object.entries({ ...SOUND, ...files })) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return { src: join(dir, 'extend'), core: join(dir, 'core') };
};

const sheetsWith = (files?: Record<string, string>) =>
  readTokenSheets(packageWith(files));

const CARD = '../core/Card.css';
const sans = () => '--font-sans';

// Every case of the contract, registered here, over sheets that keep every rule. The
// faint pair is the known gap: its row passes because the pair still fails.
tokenContract({
  ...packageWith(),
  fontTokens: ['--font-sans'],
  textPairs: [['--color-faint', '--color-bg']],
  knownContrastGaps: [
    ['light', '--color-faint', '--color-bg'],
    ['dark', '--color-faint', '--color-bg'],
  ],
});

describe('contrast maths', () => {
  it('rates black on white at the maximum 21:1', () => {
    // Arrange & Act & Assert
    expect(contrastRatio(parseColour('#000'), parseColour('#fff'))).toBe(21);
  });

  it('rates the mid-grey that sits on the AA boundary at 4.54:1', () => {
    // Arrange & Act & Assert
    expect(contrastRatio(parseColour('#767676'), parseColour('#ffffff'))).toBeCloseTo(
      4.54,
      2,
    );
  });

  it.each([
    ['#1234', { r: 17, g: 34, b: 51, a: 68 / 255 }],
    ['#11223344', { r: 17, g: 34, b: 51, a: 68 / 255 }],
    ['rgb(17 34 51 / 0.5)', { r: 17, g: 34, b: 51, a: 0.5 }],
    ['rgb(17, 34, 51)', { r: 17, g: 34, b: 51, a: 1 }],
  ])('reads the alpha %s states', (value, expected) => {
    // Arrange & Act & Assert
    expect(parseColour(value)).toEqual(expected);
  });

  it.each(['papayawhip', 'rgb(1 2)'])('refuses %s rather than rating it', (value) => {
    // Arrange & Act & Assert
    expect(() => parseColour(value)).toThrow();
  });

  it('lays a translucent colour over its ground', () => {
    // Arrange
    const half = parseColour('rgb(0 0 0 / 0.5)');

    // Act
    const flat = flatten(half, parseColour('#fff'));

    // Assert
    expect(flat).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 });
  });

  it('rates a translucent role as it is seen, over the page', () => {
    // Arrange
    const sheets = sheetsWith({
      'extend/tokens.css': `${TOKENS}:root { --color-tint: rgb(17 17 17 / 0.08); }`,
    });

    // Act
    const ratio = sheets.roleContrast('light', '--color-text', '--color-tint');

    // Assert
    // Read raw, the tint is the ink itself, and the ratio would be 1.
    expect(ratio).toBeGreaterThan(15);
  });
});

describe('colour literal detection', () => {
  it.each([
    '#fafaf9',
    'rgb(33 72 230 / 0.08)',
    'papayawhip',
    '1px solid tomato',
    'var(--color-bg, papayawhip)',
  ])('catches %s', (value) => {
    // Arrange & Act & Assert
    expect(colourLiteralIn(value)).toBeDefined();
  });

  it.each(['var(--color-wash-rose)', 'transparent', 'inherit'])('passes %s', (value) => {
    // Arrange & Act & Assert
    expect(colourLiteralIn(value)).toBeUndefined();
  });
});

describe('token rules', () => {
  it('names a token no theme declares', () => {
    // Arrange
    const sheets = sheetsWith();

    // Act & Assert
    expect(() => sheets.resolveToken('dark', '--color-gone')).toThrow(
      '--color-gone does not resolve to a literal in the dark theme',
    );
  });

  it('finds a variable nothing declares, in a sheet or in a component', () => {
    // Arrange
    const sheets = sheetsWith({
      'core/Card.css':
        '.card { color: var(--color-gone); width: var(--share); top: var(--x, 0); }',
      'core/Card.tsx':
        "export const Card = () => <i style={{ '--share': 1, top: 'var(--lost)' }} />;",
    });

    // Act & Assert
    expect(undeclaredVariables(sheets)).toEqual(['--color-gone', '--lost']);
  });

  it('finds a raw step read outside the token sheets', () => {
    // Arrange
    const sheets = sheetsWith({ 'core/Card.css': '.card { color: var(--c-ink); }' });

    // Act & Assert
    expect(rawStepEscapes(sheets)).toEqual([`${CARD}:1: .card { color: var(--c-ink); }`]);
  });

  it('finds a step no role reads, and counts one a theme alone reads as read', () => {
    // Arrange
    const sheets = sheetsWith({
      'extend/tokens.css': `${TOKENS}:root { --c-unread: #123; --c-night: #456; }
        [data-theme='dark'] { --color-bg: var(--c-night); }`,
    });

    // Act & Assert
    expect(orphanSteps(sheets)).toEqual(['--c-unread']);
  });

  it('finds a role a theme leaves as it was, but not one marked theme-invariant', () => {
    // Arrange
    const sheets = sheetsWith({
      'extend/tokens.css': `${TOKENS}:root { --color-new: #123; }${DARK}`,
    });

    // Act & Assert
    expect(unremappedRoles(sheets, 'dark')).toEqual(['--color-new']);
  });

  it('finds a block for a theme nobody can choose', () => {
    // Arrange
    const sheets = sheetsWith({
      'extend/tokens.css': `${TOKENS}${DARK}[data-theme='retired'] { --color-bg: #123; }`,
    });

    // Act & Assert
    expect(unknownThemeBlocks(sheets)).toEqual(["[data-theme='retired']"]);
  });

  it('finds a colour and a family a rule sheet states for itself', () => {
    // Arrange
    const sheets = sheetsWith({
      'core/Card.css': '.card {\n  color: tomato;\n  font-family: Georgia;\n}',
    });

    // Act & Assert
    expect(colourLiterals(sheets, CARD)).toEqual([`${CARD}:2: color: tomato`]);
    expect(familyLiterals(sheets, CARD)).toEqual([`${CARD}:3: Georgia`]);
  });

  it.each([
    ['font-weight: 700', '.card: font-weight: 700 is not a token'],
    ['font-weight: var(--weight-bold)', '.card: Hosted has no 700 face'],
    [
      'font-weight: var(--weight-bold); font-family: Georgia',
      '.card: font-family: Georgia is not a token',
    ],
  ])('finds the weight no face draws in "%s"', (declarations, offence) => {
    // Arrange
    const sheets = sheetsWith({
      'extend/tokens.css': `${TOKENS}:root { --weight-bold: 700; }${DARK}`,
      'core/Card.css': `.card { ${declarations} }`,
    });

    // Act & Assert
    expect(unhostedWeights(sheets, CARD, sans)).toEqual([offence]);
  });

  it('judges the override and not the shared rule it restates', () => {
    // Arrange
    const sheets = sheetsWith({
      'extend/tokens.css': `${TOKENS}:root { --weight-bold: 700; }${DARK}`,
      'extend/overrides.css': '.card { font-weight: var(--weight-regular); }',
      'core/Card.css': '.card { font-weight: var(--weight-bold); }',
    });

    // Act & Assert
    expect(unhostedWeights(sheets, CARD, sans)).toEqual([]);
    expect(unhostedWeights(sheets, 'overrides.css', sans)).toEqual([]);
  });

  it('finds a system family in a stack, unless this repository hosts it', () => {
    // Arrange
    const files = {
      'extend/tokens.css': `:root { --font-sans: 'Roboto', Menlo, sans-serif; }`,
      'extend/fonts.css': FONTS.replace('Hosted', 'Roboto'),
    };

    // Act & Assert
    expect(systemFamiliesIn(sheetsWith(files), '--font-sans')).toEqual(['Menlo']);
  });

  it('finds a weight token and a face with nothing behind them', () => {
    // Arrange
    const sheets = sheetsWith({
      'extend/tokens.css': `${TOKENS}:root { --weight-bold: 700; }${DARK}`,
      'extend/fonts.css': FONTS.replace('hosted-400', 'hosted-lost'),
    });

    // Act & Assert
    expect(weightsWithNoFace(sheets)).toEqual(['700']);
    expect(missingFontFiles(sheets)).toEqual(['Hosted 400: ./fonts/hosted-lost.woff2']);
    expect(orphanFontFiles(sheets)).toEqual(['hosted-400.woff2']);
  });

  it('leaves out the folders exempt from the woff2 rule, and no other', () => {
    // Arrange
    const sheets = sheetsWith({
      'extend/fonts/og/card.ttf': '',
      'extend/fonts/raw/card.ttf': '',
    });

    // Act
    const bound = boundFontFiles(sheets, ['og']);

    // Assert
    expect(bound.sort()).toEqual([
      'hosted-400.woff2',
      'hosted-LICENCE.txt',
      'raw/card.ttf',
    ]);
  });
});
