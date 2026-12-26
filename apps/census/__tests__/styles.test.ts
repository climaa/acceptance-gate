import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

/**
 * Census's stylesheet, checked structurally: never for how it looks.
 *
 * `app/globals.css` is a manifest of `app/styles/*.css`, and order in it is the
 * cascade. A section file it does not list is never loaded, and nothing breaks
 * loudly when a rule silently stops applying; a listed file that is gone fails
 * the build, but only the build. This keeps the two in step at test time.
 */

const APP = path.join(process.cwd(), 'app');
const STYLES = path.join(APP, 'styles');

function imported(): string[] {
  const manifest = fs.readFileSync(path.join(APP, 'globals.css'), 'utf8');
  return [...manifest.matchAll(/@import '\.\/styles\/([^']+)'/g)].map(
    (match) => match[1] ?? '',
  );
}

describe('app/globals.css', () => {
  it('imports every section in app/styles once, and nothing else', () => {
    // Arrange
    const sections = fs.readdirSync(STYLES).filter((name) => name.endsWith('.css'));

    // Act
    const listed = imported();

    // Assert
    expect([...listed].sort()).toEqual([...sections].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('holds no rules of its own, only the design system and its sections', () => {
    // Arrange
    const manifest = fs.readFileSync(path.join(APP, 'globals.css'), 'utf8');

    // Act
    const rules = manifest
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('@import '));

    // Assert
    expect(rules).toEqual([]);
  });
});

/** A sheet without its comments, which name families and properties too. */
const sheet = (file: string) =>
  fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** A declaration's value in `css`, its white space made one; the first one written. */
const valueOf = (css: string, property: string) =>
  new RegExp(`(?:^|[\\s{;])${property}:\\s*([^;]+);`)
    .exec(css)?.[1]
    ?.replace(/\s+/g, ' ')
    .trim();

/** The `@font-face` block that declares `family`. */
const faceOf = (css: string, family: string) =>
  [...css.matchAll(/@font-face\s*{([^}]*)}/g)]
    .map(([, block = '']) => block)
    .find((block) => valueOf(block, 'font-family') === `'${family}'`) ?? '';

describe('app/styles/fonts.css', () => {
  const designSystem = path.dirname(
    createRequire(import.meta.url).resolve('@gate/ui-extend/styles.css'),
  );
  const own = sheet(path.join(STYLES, 'fonts.css'));
  const STAND_IN = 'Fraunces stand-in';

  it('only adds the stand-in to the display stack the design system states', () => {
    // Arrange
    const stated = valueOf(
      sheet(path.join(designSystem, 'tokens.css')),
      '--font-display',
    );

    // Act
    const stack = valueOf(own, '--font-display');

    // Assert
    expect(stack?.replace(` '${STAND_IN}',`, '')).toBe(stated);
    expect(stack).toContain(STAND_IN);
  });

  it('stands in for the glyphs Fraunces draws and no others, at its weight', () => {
    // Arrange
    const fraunces = faceOf(sheet(path.join(designSystem, 'fonts.css')), 'Fraunces');

    // Act
    const standIn = faceOf(own, STAND_IN);

    // Assert
    expect(valueOf(standIn, 'unicode-range')).toBe(valueOf(fraunces, 'unicode-range'));
    expect(valueOf(standIn, 'font-weight')).toBe(valueOf(fraunces, 'font-weight'));
    expect(valueOf(standIn, 'unicode-range')).toMatch(/^U\+/);
  });

  it('downloads nothing', () => {
    // Arrange & Act
    const source = valueOf(faceOf(own, STAND_IN), 'src');

    // Assert
    expect(source).toMatch(/^local\(/);
    expect(own).not.toContain('url(');
  });
});
