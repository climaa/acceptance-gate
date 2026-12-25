import * as fs from 'node:fs';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — same reason as
// content.test.ts: tsconfig's `**/*.ts` include means tsc typechecks this file.
import { describe, expect, it } from 'vitest';

/**
 * globals.css holds only what this app draws itself. Everything the design
 * system now renders was deleted along with the markup that used it, and this
 * is what keeps the next one from being left behind: dead CSS ships, costs
 * bytes, and is invisible to every other check in the repo.
 *
 * Structural, never appearance: no colour, size or ratio is read here — only
 * which selectors exist and whether anything renders them.
 */

const BLOG_DIR = path.resolve(__dirname, '..');
const GLOBALS_CSS = path.join(BLOG_DIR, 'app', 'globals.css');

/** Class names the design system owns; a rule naming one is a duplicate of it. */
const RETIRED = [
  'site-header',
  'site-header__inner',
  'site-brand',
  'site-nav',
  'site-footer',
  'post-card__link',
  'post-card__title',
  'post-card__desc',
  'post-meta',
  'article-header',
  'article-header__title',
];

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

/** Everything that can name a class: the app's own sources and the stylesheet. */
const sources = ['app', 'lib', 'components']
  .flatMap((dir) => walk(path.join(BLOG_DIR, dir)))
  .filter((file) => /\.(tsx?|css)$/.test(file))
  .map((file) => ({
    name: path.relative(BLOG_DIR, file),
    isStylesheet: file === GLOBALS_CSS,
    text: fs.readFileSync(file, 'utf8'),
  }));

const css = fs
  .readFileSync(GLOBALS_CSS, 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  // `@import '@gate/ui-extend/styles.css';` would otherwise read as a `.css` selector.
  .replace(/@[^;{]*;/g, '');

/** The sources that can render a class. The stylesheet declares rules, not markup. */
const renderers = sources.filter((source) => !source.isStylesheet);

/** Every class name the stylesheet declares a rule for. */
const declaredClasses = [
  ...new Set(
    [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(
      ([, selector]) => (selector ?? '').match(/\.[-\w]+/g) ?? [],
    ),
  ),
].sort();

/**
 * The class as a whole word, so `site-header` does not match the design
 * system's own `ds-site-header` in rendered markup or in an import.
 */
const mentions = (text: string, className: string) =>
  new RegExp(`(?<![\\w-])${className}(?![\\w-])`).test(text);

describe('app/globals.css', () => {
  // A sweep that found no rules would pass forever while protecting nothing —
  // the same guard ui-copy.test.ts carries.
  it('declares rules to check', () => {
    // Arrange & Act & Assert
    expect(declaredClasses.length).toBeGreaterThan(0);
  });

  it.each(declaredClasses)('%s is rendered by something', (selector) => {
    // Arrange
    const className = selector.slice(1);

    // Act
    const consumers = renderers.filter((source) => mentions(source.text, className));

    // Assert
    expect(consumers).not.toHaveLength(0);
  });
});

describe('the design system’s markup', () => {
  // Not just absent from the stylesheet: a page still writing one of these has
  // markup of its own where a component belongs, which is the duplication this
  // whole change removes.
  it.each(RETIRED)('%s survives nowhere in the app', (className) => {
    // Arrange & Act
    const survivors = sources
      .filter((source) => mentions(source.text, className))
      .map((source) => source.name);

    // Assert
    expect(survivors).toEqual([]);
  });
});

/**
 * Every timing arrives through a token, the way every colour already does in
 * `packages/ui`'s own sheets. Still structural rather than appearance: what is
 * read here is the SHAPE of the declaration — a literal where a `var()` belongs
 * — never how long the animation is or whether that length looks right. The
 * duration a reader sees is the token's business, and the token is one edit.
 *
 * A hardcoded duration is the kind of thing that survives review indefinitely:
 * it is invisible to the differ, which photographs frozen frames and so cannot
 * see time at all, and it is invisible to lint. This is the only check in the
 * repo that would catch one.
 */
const TIME_LITERAL = /(?<![\w.-])\d+(?:\.\d+)?m?s(?![\w-])/;

/** Every declaration the stylesheet makes, comments already stripped. */
const declarations = [...css.matchAll(/\{([^{}]*)\}/g)]
  .flatMap(([, body]) => (body ?? '').split(';'))
  .map((text) => text.trim())
  .filter((text) => text.includes(':'))
  .map((text) => ({
    prop: text.slice(0, text.indexOf(':')).trim(),
    value: text.slice(text.indexOf(':') + 1).trim(),
  }));

describe('app/globals.css timings', () => {
  // The same sweep guard as above: a parse that found nothing would pass
  // forever while protecting nothing.
  it('finds declarations to check', () => {
    // Arrange & Act & Assert
    expect(declarations.length).toBeGreaterThan(0);
  });

  it('states no literal duration — every timing arrives through a token', () => {
    // Arrange & Act
    const literals = declarations
      .filter(({ value }) => TIME_LITERAL.test(value))
      .map(({ prop, value }) => `${prop}: ${value}`);

    // Assert
    expect(literals).toEqual([]);
  });
});
