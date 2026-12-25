import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { inlineFonts, readLook } from '@/lib/look.ts';

/**
 * A child's census wears the child's tokens over the parent's: what the child
 * defines wins, what only the parent defines stays. The parent's sheet is the
 * real `packages/ui-extend/src/tokens.css`; the child is a fixture written to a
 * throwaway `CENSUS_DATA_DIR`, as `census:measure --root` would leave it.
 */
const PARENT = readFileSync(
  path.resolve(import.meta.dirname, '../../../packages/ui-extend/src/tokens.css'),
  'utf8',
);

/** A woff2's magic number and a little more: bytes the data URI must carry. */
const FACE = Buffer.from('wOF2-child-face');

const CHILD_TOKENS = `:root {
  --color-accent: #0a7ea4;
  --font-sans: 'Manrope', sans-serif;
}

[data-theme='dark'] {
  --color-accent: #7dd3fc;
}
`;

const CHILD_FONTS = `@font-face {
  font-family: 'Manrope';
  font-weight: 400;
  src: url('./fonts/manrope-latin-400-normal.woff2') format('woff2');
}
`;

/**
 * The custom properties one selector ends with after `sheets` are applied in
 * order, the last declaration winning: the cascade between same-specificity
 * rules, which is how the layout layers the two. Comments are dropped first.
 */
function propertiesOf(selector: string, ...sheets: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const sheet of sheets) {
    const css = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const block of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (block[1]!.trim() !== selector) continue;
      for (const decl of block[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
        out.set(decl[1]!, decl[2]!.trim());
    }
  }
  return out;
}

describe('readLook', () => {
  let data: string | undefined;
  afterEach(() => {
    if (data) rmSync(data, { recursive: true, force: true });
    data = undefined;
  });

  const child = (files: Record<string, string | Buffer>) => {
    data = mkdtempSync(path.join(tmpdir(), 'census-data-'));
    for (const [name, body] of Object.entries(files)) {
      const file = path.join(data, 'look', name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body);
    }
    return data;
  };

  const portafolio = () =>
    child({
      'tokens.css': CHILD_TOKENS,
      'fonts.css': CHILD_FONTS,
      'fonts/manrope-latin-400-normal.woff2': FACE,
    });

  it('serves nothing with CENSUS_DATA_DIR unset or empty', () => {
    // Act
    const unset = readLook(undefined);
    const empty = readLook('');

    // Assert
    expect(unset).toBeNull();
    expect(empty).toBeNull();
  });

  it('serves nothing for a measurement with no look beside it', () => {
    // Arrange
    const dir = child({});

    // Act
    const look = readLook(dir);

    // Assert
    expect(look).toBeNull();
  });

  it("wears the child's value for a property both define", () => {
    // Arrange
    const dir = portafolio();

    // Act
    const look = readLook(dir)!;

    // Assert
    const root = propertiesOf(':root', PARENT, look);
    const dark = propertiesOf("[data-theme='dark']", PARENT, look);
    expect(propertiesOf(':root', PARENT).get('--color-accent')).not.toBe('#0a7ea4');
    expect(root.get('--color-accent')).toBe('#0a7ea4');
    expect(root.get('--font-sans')).toBe("'Manrope', sans-serif");
    expect(dark.get('--color-accent')).toBe('#7dd3fc');
  });

  it("keeps the parent's value for a property only the parent defines", () => {
    // Arrange
    const dir = portafolio();

    // Act
    const look = readLook(dir)!;

    // Assert
    const root = propertiesOf(':root', PARENT, look);
    expect(root.get('--c-chart-blue-600')).toBeDefined();
    expect(root.get('--c-chart-blue-600')).toBe(
      propertiesOf(':root', PARENT).get('--c-chart-blue-600'),
    );
  });

  it('serves the faces before the tokens that name them, each from its own woff2', () => {
    // Arrange
    const dir = portafolio();

    // Act
    const look = readLook(dir)!;

    // Assert
    expect(look.indexOf('@font-face')).toBeLessThan(look.indexOf(':root'));
    expect(look).toContain(`url('data:font/woff2;base64,${FACE.toString('base64')}')`);
    expect(look).not.toContain('./fonts/');
  });

  it('serves the tokens alone for a child with no fonts.css', () => {
    // Arrange
    const dir = child({ 'tokens.css': CHILD_TOKENS });

    // Act
    const look = readLook(dir);

    // Assert
    expect(look).toBe(CHILD_TOKENS);
  });

  it('serves the derived chart scale after the tokens, so it fills what they leave out', () => {
    // Arrange
    const charts = "[data-theme='dark'] {\n  --color-chart: #8aa4ff;\n}\n";
    const dir = child({ 'tokens.css': CHILD_TOKENS, 'charts.css': charts });

    // Act
    const look = readLook(dir)!;

    // Assert
    expect(look).toBe(`${CHILD_TOKENS}\n${charts}`);
    expect(propertiesOf("[data-theme='dark']", PARENT, look).get('--color-chart')).toBe(
      '#8aa4ff',
    );
  });

  it('refuses a font that is not beside the sheet', () => {
    // Arrange
    const dir = child({ 'tokens.css': CHILD_TOKENS, 'fonts.css': CHILD_FONTS });

    // Act
    const read = () => readLook(dir);

    // Assert
    expect(read).toThrow(/fonts\.css names \.\/fonts\/manrope-latin-400-normal\.woff2/);
  });
});

describe('inlineFonts', () => {
  const read = () => FACE;

  it.each([
    ['a CDN', 'https://fonts.gstatic.com/s/manrope/v1/a.woff2'],
    ['a TTF', './fonts/manrope.ttf'],
    ['a path out of the look', '../../secret.woff2'],
  ])('refuses %s', (_what, href) => {
    // Arrange
    const css = `@font-face { src: url("${href}"); }`;

    // Act
    const inline = () =>
      inlineFonts('fonts.css', css, (relative) =>
        relative.startsWith('..') ? null : read(),
      );

    // Assert
    expect(inline).toThrow(/only a self-hosted woff2 beside it is served/);
  });

  it('inlines an unquoted url too', () => {
    // Act
    const css = inlineFonts('fonts.css', 'src: url(fonts/a.woff2);', read);

    // Assert
    expect(css).toBe(`src: url('data:font/woff2;base64,${FACE.toString('base64')}');`);
  });
});
