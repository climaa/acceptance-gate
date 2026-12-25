import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD } from '../lib/og';

/**
 * The card's colours against `tokens.css`. satori reads no custom property, so
 * `lib/og.tsx` repeats the light theme by hand, and a copy nobody ties goes stale the
 * day the palette moves. Structural, not appearance: nothing here asks whether a
 * colour looks right, only whether it is still the token it restates.
 */
const APP = path.resolve(import.meta.dirname, '..');
const read = (...segments: string[]) =>
  fs.readFileSync(path.join(APP, ...segments), 'utf8');

/** Comments come off first: they name tokens, and `(#495)` reads as a colour. */
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*/g, '');

const TOKENS = withoutComments(
  read('..', '..', 'packages', 'ui-extend', 'src', 'tokens.css'),
);

/** `:root` comes first in the sheet, so a property's first definition is light's. */
function lightValue(property: string): string | undefined {
  const value = new RegExp(`${property}:\\s*([^;]+);`).exec(TOKENS)?.[1]?.trim();
  const reference = /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];

  return reference === undefined ? value : lightValue(reference);
}

/** A hex, a colour function, or a colour property given a string: `color: 'white'`. */
const COLOUR =
  /\b(?:color|\w+Color)\s*:\s*['"`][^'"`]*|#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\([^)]*\)/gi;

describe('CARD', () => {
  it('repeats the light value of the token each colour names', () => {
    // Arrange
    const tokens = {
      bg: lightValue('--color-bg'),
      text: lightValue('--color-text'),
      muted: lightValue('--color-text-muted'),
      accent: lightValue('--color-accent'),
      border: lightValue('--color-border'),
      // A panel well: no role is named for it, so it is tied to its step of the palette.
      surface: lightValue('--c-cream-50'),
    };

    // Act & Assert
    expect(CARD).toEqual(tokens);
  });

  it('holds every colour lib/og.tsx writes, so none is left without its token', () => {
    // Arrange
    const source = withoutComments(read('lib', 'og.tsx'));

    // Act
    const written = source.match(COLOUR);

    // Assert
    expect(written).toEqual(Object.values(CARD));
  });
});
