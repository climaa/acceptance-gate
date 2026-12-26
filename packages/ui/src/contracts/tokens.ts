/**
 * The token contract.
 *
 * Every repository declares its own palette, type and themes in `ui-extend`, and the
 * shared components read them by name. These are the rules that hold the two together,
 * over the real sheets of both packages. What only one repository has (its extra
 * contrast pairs, its themes, its board) it states here or asserts beside the call,
 * with the sheets this returns.
 *
 * The two contrast blocks are provisional: rendered accessibility is axe's claim to
 * make, on real DOM and computed colour, and they cover the pairs no scenario opens.
 * Every other block is structural, a rule pixels cannot see.
 */
import { describe, expect, it } from 'vitest';

import {
  boundFontFiles,
  colourLiterals,
  familyLiterals,
  manifestImports,
  missingFontFiles,
  orphanFontFiles,
  orphanSteps,
  rawStepEscapes,
  systemFamiliesIn,
  undeclaredVariables,
  unhostedWeights,
  unknownThemeBlocks,
  unremappedRoles,
  variablesRead,
  weightsWithNoFace,
} from './token-rules';
import {
  readTokenSheets,
  themeSelector,
  type TokenSheets,
  type TokenSheetsOptions,
} from './token-sheets';

/** A role and the role it is drawn on. */
export type RolePair = readonly [foreground: string, background: string];
/** One of those in one theme. */
export type ThemedPair = readonly [theme: string, foreground: string, background: string];

export type TokenContract = TokenSheetsOptions & {
  /** The tokens that name a font stack. */
  fontTokens: readonly string[];
  /** Text pairs this repository draws besides the shared components'. */
  textPairs?: readonly RolePair[];
  /** Boundaries a component is identified by, besides the focus ring. */
  nonTextPairs?: readonly RolePair[];
  /** Pairs below their minimum today. Each must still fail: one that is mended is
   *  dropped from here, never a threshold softened. */
  knownContrastGaps?: readonly ThemedPair[];
  /** Folders of `fonts/` exempt from the woff2-only rule. Named one by one, so that
   *  each allowance is a decision. */
  fontDirExemptions?: readonly string[];
  /** The token a rule with no `font-family` of its own renders in. */
  inheritedFamily?: (selector: string) => string;
};

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

/** What the shared components draw text in. */
const SHARED_TEXT_PAIRS: readonly RolePair[] = [
  ['--color-text', '--color-bg'],
  ['--color-text', '--color-bg-subtle'],
  ['--color-text', '--color-bg-muted'],
  ['--color-text-muted', '--color-bg'],
  ['--color-accent', '--color-bg'], // links
  ['--color-text-inverted', '--color-accent'], // primary button
  ['--color-success-fg', '--color-success-surface'],
  ['--color-warning-fg', '--color-warning-surface'],
  ['--color-danger-fg', '--color-danger-surface'],
  ['--color-on-danger-solid', '--color-danger-solid'],
  ['--color-code-fg', '--color-code-bg'],
];

// The focus ring alone. SC 1.4.11 covers boundaries *required to identify a component*:
// whether a border is one is each repository's to say.
const SHARED_NON_TEXT_PAIRS: readonly RolePair[] = [['--color-focus-ring', '--color-bg']];

/** Permitted only *after* a self-hosted family, as the last-resort keyword. */
const GENERIC_FAMILIES = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
]);

const contrastCases = (
  title: string,
  sheets: TokenSheets,
  minimum: number,
  pairs: readonly RolePair[],
  gaps: readonly ThemedPair[],
) => {
  const keyOf = (pair: ThemedPair) => pair.join(' ');
  const gapKeys = new Set(gaps.map(keyOf));
  const all = sheets.themes.flatMap((theme) =>
    pairs.map(([fg, bg]): ThemedPair => [theme, fg, bg]),
  );
  const expectContrast = (theme: string, fg: string, bg: string) => {
    const ratio = sheets.roleContrast(theme, fg, bg);
    expect(
      ratio,
      `${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, below the ${minimum}:1 minimum`,
    ).toBeGreaterThanOrEqual(minimum);
  };

  describe(title, () => {
    it.each(all.filter((pair) => !gapKeys.has(keyOf(pair))))(
      `%s: %s on %s meets ${minimum}:1`,
      expectContrast,
    );

    it.fails.each(all.filter((pair) => gapKeys.has(keyOf(pair))))(
      '%s: %s on %s is a known gap; retune the palette, then drop it from the list',
      expectContrast,
    );
  });
};

const themeCases = (sheets: TokenSheets) => {
  describe('theme resolution', () => {
    it('draws some role differently in every theme', () => {
      // Arrange
      const roles = sheets.rootDecls.filter((decl) => decl.prop.startsWith('--color-'));

      // Act
      const looks = sheets.themes.map((theme) =>
        roles.map((decl) => sheets.resolveToken(theme, decl.prop)).join(' '),
      );

      // Assert
      expect(new Set(looks).size).toBe(sheets.themes.length);
    });

    it.each(sheets.blockThemes)('remaps every :root --color-* role in %s', (theme) => {
      // Arrange & Act & Assert
      expect(unremappedRoles(sheets, theme)).toEqual([]);
    });

    it('holds one block per theme, and none for a theme nobody can choose', () => {
      // Arrange & Act
      const empty = sheets.blockThemes.filter(
        (theme) => sheets.blockDecls.get(theme)?.length === 0,
      );

      // Assert
      expect(empty.map(themeSelector)).toEqual([]);
      expect(unknownThemeBlocks(sheets)).toEqual([]);
    });
  });
};

const tokenCases = (sheets: TokenSheets) => {
  describe('token contract', () => {
    it('declares every variable a rule or a component reads without a fallback', () => {
      // Arrange & Act & Assert
      expect(variablesRead(sheets).size).toBeGreaterThan(0);
      expect(undeclaredVariables(sheets)).toEqual([]);
    });

    it('never references a raw --c-* step outside the token sheets', () => {
      // Arrange & Act & Assert
      expect(rawStepEscapes(sheets)).toEqual([]);
    });

    it('references every raw --c-* step from at least one --color-* role', () => {
      // Arrange & Act & Assert
      expect(orphanSteps(sheets)).toEqual([]);
    });
  });
};

const ruleSheetCases = (
  sheets: TokenSheets,
  inheritedFamily: (selector: string) => string,
) => {
  describe.each(sheets.ruleSheets)('%s', (sheet) => {
    it('states no literal colour: every colour arrives through a role', () => {
      // Arrange & Act & Assert
      expect(colourLiterals(sheets, sheet)).toEqual([]);
    });

    // A family written out here is one fonts.css never declared a face for, so it
    // resolves to whatever the machine has and the capture stops being reproducible.
    it('names no family of its own: every family arrives through a token', () => {
      // Arrange & Act & Assert
      expect(familyLiterals(sheets, sheet)).toEqual([]);
    });

    // A weight with no face is not a missing font, it is a synthesized one: the engine
    // thickens the nearest face itself, its own way on each platform, and nothing would
    // notice until a capture diverged.
    it('asks each family only for a weight it ships a face for', () => {
      // Arrange & Act & Assert
      expect(unhostedWeights(sheets, sheet, inheritedFamily)).toEqual([]);
    });
  });
};

const fontTokenCases = (sheets: TokenSheets, fontTokens: readonly string[]) => {
  const leading = () => fontTokens.map((token) => sheets.familyStack(token)[0] ?? '');

  describe('font tokens', () => {
    describe.each(fontTokens)('%s', (token) => {
      it('leads with a family fonts.css self-hosts', () => {
        // Arrange & Act & Assert
        expect([...sheets.hostedFamilies]).toContain(sheets.familyStack(token)[0]);
      });

      it('names no system-resolved family', () => {
        // Arrange & Act & Assert
        expect(systemFamiliesIn(sheets, token)).toEqual([]);
      });

      it('falls back only to a generic keyword', () => {
        // Arrange & Act
        const fallbacks = sheets.familyStack(token).slice(1);

        // Assert
        expect(fallbacks.filter((family) => !GENERIC_FAMILIES.has(family))).toEqual([]);
      });
    });

    it('gives each font token a family of its own', () => {
      // Arrange & Act & Assert
      expect(new Set(leading()).size).toBe(fontTokens.length);
    });

    // A family can be declared, committed and served while no token names it, in which
    // case its bytes ship on every visit and nothing ever paints with them.
    it('leads some token with every family fonts.css self-hosts', () => {
      // Arrange & Act
      const led = new Set(leading());

      // Assert
      expect([...sheets.hostedFamilies].filter((family) => !led.has(family))).toEqual([]);
    });
  });
};

const fontFaceCases = (sheets: TokenSheets) => {
  describe('fonts.css', () => {
    it('is imported by styles.css', () => {
      // Arrange & Act & Assert
      expect(manifestImports(sheets)).toContain('./fonts.css');
    });

    it('declares a face for every weight a --weight-* token asks for', () => {
      // Arrange & Act & Assert
      expect(weightsWithNoFace(sheets)).toEqual([]);
    });

    // A half-copied set does not error: it renders as a fallback, in silence.
    it('resolves every src: URL to a file on disk', () => {
      // Arrange & Act & Assert
      expect(missingFontFiles(sheets)).toEqual([]);
    });

    it.each(sheets.faces.map((face) => [face.label, face] as const))(
      '%s blocks rather than swaps, within a unicode-range',
      (_label, face) => {
        // Arrange & Act & Assert
        expect(face.descriptors.get('font-display')).toBe('block');
        expect(face.descriptors.get('unicode-range')).toMatch(/^U\+/i);
      },
    );
  });
};

const fontFileCases = (sheets: TokenSheets, exemptions: readonly string[]) => {
  describe('src/fonts/', () => {
    it('holds only woff2 binaries and licence texts', () => {
      // Arrange & Act
      const files = boundFontFiles(sheets, exemptions);

      // Assert
      expect(files.filter((entry) => !/\.(woff2|txt)$/.test(entry))).toEqual([]);
    });

    it('carries one licence text per self-hosted family', () => {
      // Arrange & Act
      const files = boundFontFiles(sheets, exemptions);

      // Assert
      expect(files.filter((entry) => entry.endsWith('.txt'))).toHaveLength(
        sheets.hostedFamilies.size,
      );
    });

    it('commits no woff2 that fonts.css never references', () => {
      // Arrange & Act & Assert
      expect(orphanFontFiles(sheets)).toEqual([]);
    });
  });
};

/** Asserts the contract over one extend package and the shared components it dresses,
 *  and returns the sheets it read, for the rules only that repository has. */
export const tokenContract = ({
  fontTokens,
  textPairs = [],
  nonTextPairs = [],
  knownContrastGaps = [],
  fontDirExemptions = [],
  inheritedFamily = () => '--font-sans',
  ...options
}: TokenContract): TokenSheets => {
  const sheets = readTokenSheets(options);

  contrastCases(
    'text contrast (WCAG AA)',
    sheets,
    AA_TEXT,
    [...SHARED_TEXT_PAIRS, ...textPairs],
    knownContrastGaps,
  );
  contrastCases(
    'non-text contrast (WCAG 2.1 SC 1.4.11)',
    sheets,
    AA_NON_TEXT,
    [...SHARED_NON_TEXT_PAIRS, ...nonTextPairs],
    knownContrastGaps,
  );
  themeCases(sheets);
  tokenCases(sheets);
  ruleSheetCases(sheets, inheritedFamily);
  fontTokenCases(sheets, fontTokens);
  fontFaceCases(sheets);
  fontFileCases(sheets, fontDirExemptions);

  return sheets;
};
