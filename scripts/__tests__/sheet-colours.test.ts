import { describe, expect, it } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as sheetModule from '../pen/sheet-colours.mjs';

/** As a repository with a look of its own reads its boards, whatever this one answers. */
const sheetColours = (source: object, css: string, project = {}) =>
  sheetModule.sheetColours(source, css, {
    base: { look: 'parent' },
    prefix: '',
    ...project,
  });

/**
 * The colours `boards:sync` writes into 00-foundations.pen from tokens.css. The
 * expected values are literals, never read back through the shared reader, so a fault
 * in that reader fails here even though the `boards` check reads the same way.
 */
const CSS = `
/* a role in prose is not a rule: --color-bg: #bad000; */
:root {
  --c-cream: #ede6d6;
  --c-ink: #141614;
  --c-terra-500: #713520;
  --color-bg: var(--c-cream);
  --color-accent: var(--c-terra-500);
  --color-accent-subtle: rgb(113 53 32 / 0.08);
  --color-google-bg: #f2f2f2;
  --color-sheet-only: #123456;
}
[data-theme='dark'] {
  --color-bg: var(--c-ink);
  --color-accent: #80ee64;
  --color-accent-subtle: rgb(128 238 100 / 0.14);
}
`;

const look = (value: string, mode: string, name = 'parent') => ({
  value,
  theme: { mode, look: name },
});
const themed = (light: string, dark: string) => ({
  type: 'color',
  value: [look(light, 'light'), look(dark, 'dark')],
});

const foundations = (variables: Record<string, unknown>) => ({
  version: '2.28',
  children: [],
  themes: { mode: ['light', 'dark'], look: ['parent', 'portafolio'] },
  variables: {
    bg: themed('#EDE6D6', '#141614'),
    accent: themed('#713520', '#80EE64'),
    'accent-subtle': themed('#71352014', '#80EE6424'),
    'google-bg': { type: 'color', value: '#F2F2F2' },
    paper: { type: 'color', value: '#f5f2ec' },
    'font-body': { type: 'string', value: 'Atkinson Hyperlegible' },
    ...variables,
  },
});

describe('sheetColours', () => {
  it('changes nothing when every shared colour has its role’s value, whatever the case', () => {
    // Arrange
    const source = foundations({});

    // Act
    const result = sheetColours(source, CSS);

    // Assert
    expect(result).toEqual({ document: null, changes: [] });
  });

  it('writes a light change into the light entry alone, in capitals', () => {
    // Arrange
    const css = CSS.replace('--c-terra-500: #713520', '--c-terra-500: #8a4a2e');

    // Act
    const { document, changes } = sheetColours(foundations({}), css);

    // Assert
    expect(document.variables.accent).toEqual(themed('#8A4A2E', '#80EE64'));
    expect(changes).toEqual(['accent in light, #713520 → #8a4a2e']);
  });

  it('writes a dark change into the dark entry alone', () => {
    // Arrange
    const css = CSS.replace('--color-bg: var(--c-ink)', '--color-bg: #000000');

    // Act
    const { document, changes } = sheetColours(foundations({}), css);

    // Assert
    expect(document.variables.bg).toEqual(themed('#EDE6D6', '#000000'));
    expect(changes).toEqual(['bg in dark, #141614 → #000000']);
  });

  it('writes an alpha as eight hex digits, and reads one written either way as the same', () => {
    // Arrange
    const css = CSS.replace('rgb(113 53 32 / 0.08)', 'rgb(113 53 32 / 0.5)');

    // Act
    const { document } = sheetColours(foundations({}), css);

    // Assert
    expect(document.variables['accent-subtle']).toEqual(themed('#71352080', '#80EE6424'));
  });

  it('keeps a colour with one value for both themes as one value', () => {
    // Arrange
    const css = CSS.replace('--color-google-bg: #f2f2f2', '--color-google-bg: #e0e0e0');

    // Act
    const { document, changes } = sheetColours(foundations({}), css);

    // Assert
    expect(document.variables['google-bg']).toEqual({ type: 'color', value: '#E0E0E0' });
    expect(changes).toEqual([
      'google-bg in light, #f2f2f2 → #e0e0e0',
      'google-bg in dark, #f2f2f2 → #e0e0e0',
    ]);
  });

  it('gives a one-value colour a dark entry of the parent look when only dark moves', () => {
    // Arrange
    const css = CSS.replace(
      "[data-theme='dark'] {",
      "[data-theme='dark'] {\n  --color-google-bg: #333333;",
    );

    // Act
    const { document } = sheetColours(foundations({}), css);

    // Assert
    expect(document.variables['google-bg'].value).toEqual([
      { value: '#F2F2F2' },
      look('#333333', 'dark'),
    ]);
  });

  it('writes in place an entry with no theme that only one mode still reads', () => {
    // Arrange
    const bg = {
      type: 'color',
      value: [{ value: '#EDE6D6' }, { value: '#141614', theme: { mode: 'dark' } }],
    };
    const css = CSS.replace('--c-cream: #ede6d6', '--c-cream: #ffffff');

    // Act
    const { document } = sheetColours({ ...foundations({ bg }), themes: {} }, css);

    // Assert
    expect(document.variables.bg.value).toEqual([
      { value: '#FFFFFF' },
      { value: '#141614', theme: { mode: 'dark' } },
    ]);
  });

  it('writes in place a colour whose entries name no look, and adds none for a child', () => {
    // Arrange
    const focusRing = {
      type: 'color',
      value: [
        { value: '#713520', theme: { mode: 'light' } },
        { value: '#80EE64', theme: { mode: 'dark' } },
      ],
    };
    const css = CSS.replace(
      '--color-sheet-only: #123456;',
      '--color-sheet-only: #123456;\n  --color-focus-ring: #8a4a2e;',
    ).replace(
      "[data-theme='dark'] {",
      "[data-theme='dark'] {\n  --color-focus-ring: #80ee64;",
    );

    // Act
    const { document } = sheetColours(foundations({ 'focus-ring': focusRing }), css);

    // Assert
    expect(document.variables['focus-ring'].value).toEqual([
      { value: '#8A4A2E', theme: { mode: 'light' } },
      { value: '#80EE64', theme: { mode: 'dark' } },
    ]);
  });

  it('leaves a child’s entries their value and their place', () => {
    // Arrange
    const bg = {
      type: 'color',
      value: [
        look('#EDE6D6', 'light'),
        look('#FAFAF9', 'light', 'portafolio'),
        look('#141614', 'dark'),
        look('#0F1012', 'dark', 'portafolio'),
      ],
    };
    const css = CSS.replace('--c-cream: #ede6d6', '--c-cream: #ffffff');

    // Act
    const { document } = sheetColours(foundations({ bg }), css);

    // Assert
    expect(document.variables.bg.value).toEqual([
      look('#FFFFFF', 'light'),
      look('#FAFAF9', 'light', 'portafolio'),
      look('#141614', 'dark'),
      look('#0F1012', 'dark', 'portafolio'),
    ]);
  });

  it('leaves alone a name only the board has, and adds none only the sheet has', () => {
    // Arrange
    const css = CSS.replace('--c-cream: #ede6d6', '--c-cream: #ffffff');

    // Act
    const { document } = sheetColours(foundations({}), css);

    // Assert
    expect(document.variables.paper).toEqual({ type: 'color', value: '#f5f2ec' });
    expect(document.variables).not.toHaveProperty('sheet-only');
    expect(Object.keys(document.variables)).toEqual(
      Object.keys(foundations({}).variables),
    );
  });

  it('leaves a colour the sheet writes in another notation for the check to name', () => {
    // Arrange
    const css = CSS.replace('--c-ink: #141614', '--c-ink: oklch(0.2 0 0)');

    // Act
    const result = sheetColours(foundations({}), css);

    // Assert
    expect(result).toEqual({ document: null, changes: [] });
  });

  it('changes nothing when the sheet has no dark rule', () => {
    // Arrange
    const css = CSS.replace("[data-theme='dark'] {", '.other {').replace(
      '#713520',
      '#000000',
    );

    // Act
    const result = sheetColours(foundations({}), css);

    // Assert
    expect(result).toEqual({ document: null, changes: [] });
  });

  it('writes a repository’s own palette, and finds a role behind its prefix', () => {
    // Arrange
    const palette = (value: string, name: string) => ({
      value,
      theme: { palette: name },
    });
    const source = {
      ...foundations({}),
      themes: { mode: ['light', 'dark'], palette: ['own', 'other'] },
      variables: {
        'color-bg': {
          type: 'color',
          value: [palette('#EDE6D6', 'own'), palette('#111111', 'other')],
        },
      },
    };

    // Act
    const { document } = sheetColours(source, CSS, {
      base: { palette: 'own' },
      prefix: 'color-',
    });

    // Assert
    expect(document.variables['color-bg'].value).toEqual([
      palette('#EDE6D6', 'own'),
      palette('#111111', 'other'),
      { value: '#141614', theme: { mode: 'dark', palette: 'own' } },
    ]);
  });
});
