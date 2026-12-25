import * as fs from 'node:fs';
import * as path from 'node:path';

/** Reads `tokens.css` for the tests that hold a copied colour to its token. */
const SHEET = path.resolve(
  import.meta.dirname,
  '../../../packages/ui-extend/src/tokens.css',
);

/** Comments come off first: they name tokens, and `(#495)` reads as a colour. */
export const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*/g, '');

const [LIGHT = '', DARK = ''] = withoutComments(fs.readFileSync(SHEET, 'utf8')).split(
  "[data-theme='dark'] {",
);

const definition = (block: string, property: string) =>
  new RegExp(`${property}:\\s*([^;]+);`).exec(block)?.[1]?.trim();

/** The property's value in one theme, references followed. What dark does not
 *  redefine is `:root`'s. */
export function tokenValue(
  property: string,
  theme: 'light' | 'dark' = 'light',
): string | undefined {
  const own = theme === 'dark' ? definition(DARK, property) : undefined;
  const value = own ?? definition(LIGHT, property);
  const reference = /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];

  return reference === undefined ? value : tokenValue(reference, theme);
}
