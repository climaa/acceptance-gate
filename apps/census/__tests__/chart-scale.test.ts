import { describe, expect, it } from 'vitest';

import {
  chartScaleCss,
  contrast,
  customProperties,
  deriveScale,
  fromOklch,
  parseHex,
  resolve,
  toHex,
  toOklch,
} from '@/lib/chart-scale.ts';

/**
 * A child's census derives its chart scale from its accent when it defines none
 * (issue #917). The fixture is portafolio's shape: palette steps on `:root`,
 * roles pointing at them, and a dark remap nested in `@media screen`. The
 * expected hex values are the ones drawn on `x-census-pages` and approved there.
 */
const PORTAFOLIO = `:root {
  --c-paper-100: #fafaf9;
  --c-graphite-950: #0f1012;
  --c-blue-400: #8aa4ff;
  --c-blue-500: #2148e6;
  /* the accent, both themes */
  --color-bg: var(--c-paper-100);
  --color-accent: var(--c-blue-500);
}

@media screen {
  [data-theme='dark'] {
    --color-bg: var(--c-graphite-950);
    --color-accent: var(--c-blue-400);
  }
}
`;

const properties = (css: string, selector: string) =>
  [
    ...css.matchAll(
      new RegExp(`${selector.replace(/[[\]()':]/g, '\\$&')} \\{([^}]*)\\}`, 'g'),
    ),
  ]
    .flatMap((block) => [...block[1]!.matchAll(/(--[\w-]+): (#[0-9a-f]{6});/g)])
    .map((decl) => [decl[1], decl[2]]);

describe('customProperties', () => {
  it('splits declarations into light from :root and dark from a nested data-theme rule', () => {
    // Arrange
    const css = PORTAFOLIO;

    // Act
    const props = customProperties(css);

    // Assert
    expect(props.light.get('--color-accent')).toBe('var(--c-blue-500)');
    expect(props.dark.get('--color-accent')).toBe('var(--c-blue-400)');
    expect(props.dark.has('--c-blue-500')).toBe(false);
  });

  it('ignores a named theme that is neither :root nor dark', () => {
    // Arrange
    const css = `:root { --color-accent: #146bc0; }\n[data-theme='jungle'] { --color-accent: #0f0; }`;

    // Act
    const props = customProperties(css);

    // Assert
    expect(props.light.get('--color-accent')).toBe('#146bc0');
    expect(props.dark.size).toBe(0);
  });
});

describe('resolve', () => {
  it('follows var() to a literal, dark falling back to light for the palette', () => {
    // Arrange
    const props = customProperties(PORTAFOLIO);

    // Act
    const dark = resolve(props, 'dark', '--color-bg');

    // Assert
    expect(dark).toBe('#0f1012');
  });

  it('gives null for a property no rule declares, and for a reference cycle', () => {
    // Arrange
    const props = customProperties(':root { --a: var(--b); --b: var(--a); }');

    // Act
    const missing = resolve(props, 'light', '--color-accent');
    const cycle = resolve(props, 'light', '--a');

    // Assert
    expect(missing).toBeNull();
    expect(cycle).toBeNull();
  });
});

describe('parseHex', () => {
  it.each([
    ['#2148e6', '#2148e6'],
    ['#fff', '#ffffff'],
  ])('reads %s', (value, hex) => {
    // Act
    const rgb = parseHex(value);

    // Assert
    expect(toHex(rgb!)).toBe(hex);
  });

  it.each([['#2148e614'], ['rgb(0 0 0)'], ['var(--x)'], [null]])(
    'refuses %s',
    (value) => {
      // Act
      const rgb = parseHex(value);

      // Assert
      expect(rgb).toBeNull();
    },
  );
});

describe('toOklch and fromOklch', () => {
  it('round-trip an in-gamut colour', () => {
    // Arrange
    const accent = parseHex('#2148e6')!;

    // Act
    const back = toHex(fromOklch(toOklch(accent)));

    // Assert
    expect(back).toBe('#2148e6');
  });

  it('lower chroma, never lightness, to bring an out-of-gamut colour into sRGB', () => {
    // Arrange
    const vivid = [0.6, 0.4, 140] as const;

    // Act
    const rgb = fromOklch(vivid);

    // Assert
    expect(rgb.every((c) => c >= 0 && c <= 1)).toBe(true);
    expect(toOklch(rgb)[0]).toBeCloseTo(0.6, 2);
    expect(toOklch(rgb)[1]).toBeLessThan(0.4);
  });
});

describe('deriveScale', () => {
  it("turns portafolio's light accent into the four series drawn on the board", () => {
    // Arrange
    const accent = parseHex('#2148e6')!;
    const bg = parseHex('#fafaf9')!;

    // Act
    const scale = deriveScale(accent, bg, 'light');

    // Assert
    expect(scale.series).toEqual(['#2148e6', '#af0065', '#7b5c00', '#00725f']);
    expect(scale.tints).toEqual(['#b9c5f3', '#e4afcd', '#d4cbae', '#afd1cb']);
  });

  it('mixes the dark tints at 35 % into the dark background', () => {
    // Arrange
    const accent = parseHex('#8aa4ff')!;
    const bg = parseHex('#0f1012')!;

    // Act
    const scale = deriveScale(accent, bg, 'dark');

    // Assert
    expect(scale.series).toEqual(['#8aa4ff', '#ee83a5', '#caa630', '#00c5ae']);
    expect(scale.tints).toEqual(['#3a4465', '#5d3845', '#50441d', '#0a4f49']);
  });

  it('moves a series too close to the background away from it until it clears 3:1', () => {
    // Arrange
    const pale = parseHex('#9fb4ff')!;
    const bg = parseHex('#ffffff')!;

    // Act
    const scale = deriveScale(pale, bg, 'light');

    // Assert
    expect(contrast(pale, bg)).toBeLessThan(3);
    for (const hex of scale.series)
      expect(contrast(parseHex(hex)!, bg)).toBeGreaterThanOrEqual(3);
  });

  it.each(['#757575', '#767676'])(
    'clears 3:1 on %s, a background either side of luminance 0.18, where the walk turns',
    (hex) => {
      // Arrange
      const bg = parseHex(hex)!;
      const accent = parseHex(hex)!;

      // Act
      const scale = deriveScale(accent, bg, 'light');

      // Assert
      for (const series of scale.series)
        expect(contrast(parseHex(series)!, bg)).toBeGreaterThanOrEqual(3);
    },
  );
});

describe('chartScaleCss', () => {
  it('writes both themes for a child with a coloured accent and no scale', () => {
    // Act
    const css = chartScaleCss(PORTAFOLIO)!;

    // Assert
    expect(properties(css, ":root:not([data-theme='dark'])")).toContainEqual([
      '--color-chart-2',
      '#af0065',
    ]);
    expect(properties(css, "[data-theme='dark']")).toContainEqual([
      '--color-chart-4-tint',
      '#0a4f49',
    ]);
  });

  it("keeps the parent's scale in a theme whose accent is grey, as torn's light is", () => {
    // Arrange
    const torn = `:root { --color-bg: #f4f1ea; --color-accent: #111111; }
[data-theme='dark'] { --color-bg: #141210; --color-accent: #f2b23a; }`;

    // Act
    const css = chartScaleCss(torn)!;

    // Assert
    expect(css).not.toContain(':root');
    expect(properties(css, "[data-theme='dark']")[0]).toEqual([
      '--color-chart',
      '#f2b23a',
    ]);
  });

  it('writes nothing for a child that defines a chart property of its own', () => {
    // Arrange
    const own = `${PORTAFOLIO}\n:root { --color-chart: #123456; }`;

    // Act
    const css = chartScaleCss(own);

    // Assert
    expect(css).toBeNull();
  });

  it('writes nothing when the accent or background is not an opaque hex colour', () => {
    // Arrange
    const unreadable = `:root { --color-bg: white; --color-accent: oklch(0.5 0.2 260); }`;

    // Act
    const css = chartScaleCss(unreadable);

    // Assert
    expect(css).toBeNull();
  });
});
