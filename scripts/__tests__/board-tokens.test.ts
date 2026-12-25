import { describe, expect, it } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as integrity from '../board-scale-integrity.mjs';

const { tokenProblems } = integrity;

/**
 * 00-foundations' colour variables against `tokens.css`, role by role and theme by
 * theme (designs/STANDARD.md § Colour). The sheet and the variables here are small
 * fixtures; the real pair is what `pnpm turbo run boards:check` reads.
 */
const CSS = `
/* :root and [data-theme='dark'] in prose are not rules: --color-bg: #bad000; */
:root {
  --c-cream: #ede6d6;
  --c-ink: #141614;
  --color-bg: var(--c-cream);
  --color-accent-subtle: rgb(113 53 32 / 0.08);
  --color-google-bg: #f2f2f2;
  --space-1: 0.25rem;
}
[data-theme='dark'] {
  --color-bg: var(--c-ink);
  --color-accent-subtle: rgb(128 238 100 / 0.14);
}
`;

const themed = (light: string, dark: string) => ({
  type: 'color',
  value: [
    { value: light, theme: { mode: 'light' } },
    { value: dark, theme: { mode: 'dark' } },
  ],
});

const VARIABLES = {
  bg: themed('#EDE6D6', '#141614'),
  'accent-subtle': themed('#71352014', '#80EE6424'),
  'google-bg': { type: 'color', value: '#F2F2F2' },
  'font-body': { type: 'string', value: 'Atkinson Hyperlegible' },
};

const problemsOf = (variables: unknown, css = CSS, project = {}): string[] =>
  tokenProblems(variables, css, { oneSided: {}, base: {}, prefix: '', ...project });

describe('tokenProblems', () => {
  it('passes when every role has the sheet’s value, whatever the case or the alpha’s form', () => {
    // Arrange & Act
    const problems = problemsOf(VARIABLES);

    // Assert
    expect(problems).toEqual([]);
  });

  it('names the role, the theme and both values of a colour that drifted', () => {
    // Arrange
    const variables = { ...VARIABLES, bg: themed('#EDE6D6', '#000000') };

    // Act
    const problems = problemsOf(variables);

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: bg is #000000 in dark, but tokens.css says --color-bg is #141614',
    ]);
  });

  it('sees a drift that is only in the alpha', () => {
    // Arrange
    const variables = { ...VARIABLES, 'accent-subtle': themed('#713520', '#80EE6424') };

    // Act
    const problems = problemsOf(variables);

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: accent-subtle is #713520 in light, but tokens.css says --color-accent-subtle is #71352014',
    ]);
  });

  it('holds a value with no theme to both themes', () => {
    // Arrange
    const variables = { ...VARIABLES, bg: { type: 'color', value: '#EDE6D6' } };

    // Act
    const problems = problemsOf(variables);

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: bg is #ede6d6 in dark, but tokens.css says --color-bg is #141614',
    ]);
  });

  it('compares the look the project names and leaves another alone', () => {
    // Arrange
    const look = (value: string, mode: string, name: string) => ({
      value,
      theme: { mode, look: name },
    });
    const bg = {
      type: 'color',
      value: [
        look('#EDE6D6', 'light', 'parent'),
        look('#141614', 'dark', 'parent'),
        look('#FAFAF9', 'light', 'portafolio'),
        look('#0F1012', 'dark', 'portafolio'),
      ],
    };

    // Act
    const problems = problemsOf({ ...VARIABLES, bg }, CSS, { base: { look: 'parent' } });

    // Assert
    expect(problems).toEqual([]);
  });

  it('reads a role behind the prefix the boards write, and names it with it', () => {
    // Arrange
    const variables = {
      'color-bg': themed('#EDE6D6', '#000000'),
      'color-accent-subtle': VARIABLES['accent-subtle'],
      'color-google-bg': VARIABLES['google-bg'],
      paper: VARIABLES['google-bg'],
    };

    // Act
    const problems = problemsOf(variables, CSS, { prefix: 'color-' });

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: color-bg is #000000 in dark, but tokens.css says --color-bg is #141614',
      '00-foundations.pen declares the colour paper, but tokens.css has no --color-paper: take it out, or state why in ONE_SIDED_COLOURS (scripts/board-integrity/project.mjs)',
    ]);
  });

  it('names a theme a variable has no value for', () => {
    // Arrange
    const bg = { type: 'color', value: [{ value: '#EDE6D6', theme: { mode: 'light' } }] };

    // Act
    const problems = problemsOf({ ...VARIABLES, bg });

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: bg is missing in dark, but tokens.css says --color-bg is #141614',
    ]);
  });

  it('names a colour it cannot read rather than passing it', () => {
    // Arrange
    const css = CSS.replace('--c-ink: #141614', '--c-ink: oklch(0.2 0 0)');

    // Act
    const problems = problemsOf(VARIABLES, css);

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: bg is #141614 in dark, but tokens.css says --color-bg is oklch(0.2 0 0)',
    ]);
  });

  it('names a var() that leads nowhere, or back to itself', () => {
    // Arrange
    const css = CSS.replace('var(--c-ink)', 'var(--c-gone)').replace(
      'var(--c-cream)',
      'var(--color-bg)',
    );

    // Act
    const problems = problemsOf(VARIABLES, css);

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: bg is #ede6d6 in light, but tokens.css says --color-bg is unresolved',
      '00-foundations.pen: bg is #141614 in dark, but tokens.css says --color-bg is unresolved',
    ]);
  });

  it('names a colour only the board has, and a role only the sheet has', () => {
    // Arrange
    const { bg, ...rest } = VARIABLES;

    // Act
    const problems = problemsOf({ ...rest, 'chart-soft': bg });

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen declares the colour chart-soft, but tokens.css has no --color-chart-soft: take it out, or state why in ONE_SIDED_COLOURS (scripts/board-integrity/project.mjs)',
      'tokens.css has --color-bg, but 00-foundations.pen declares no colour bg: add it, or state why in ONE_SIDED_COLOURS (scripts/board-integrity/project.mjs)',
    ]);
  });

  it('passes a stated name that only one side has', () => {
    // Arrange
    const { bg, ...rest } = VARIABLES;
    const variables = { ...rest, paper: bg };

    // Act
    const problems = problemsOf(variables, CSS, {
      oneSided: { paper: 'why', bg: 'why' },
    });

    // Assert
    expect(problems).toEqual([]);
  });

  it('names a stated name that both sides have, or neither, and still compares it', () => {
    // Arrange
    const variables = { ...VARIABLES, bg: themed('#EDE6D6', '#000000') };

    // Act
    const problems = problemsOf(variables, CSS, { oneSided: { bg: 'why', gone: 'why' } });

    // Assert
    expect(problems).toEqual([
      '00-foundations.pen: bg is #000000 in dark, but tokens.css says --color-bg is #141614',
      'ONE_SIDED_COLOURS states bg, but both 00-foundations.pen and tokens.css have it: strike it off',
      'ONE_SIDED_COLOURS states gone, but neither 00-foundations.pen nor tokens.css has it: strike it off',
    ]);
  });

  it('names a sheet with no rule for a theme', () => {
    // Arrange
    const css = CSS.replace("\n[data-theme='dark'] {", '\n.other {');

    // Act
    const problems = problemsOf(VARIABLES, css);

    // Assert
    expect(problems).toEqual([
      "tokens.css has no [data-theme='dark'] rule to compare with",
    ]);
  });

  it('says nothing when the source board is missing: variableProblems names that', () => {
    // Arrange & Act
    const problems = problemsOf(undefined);

    // Assert
    expect(problems).toEqual([]);
  });
});
