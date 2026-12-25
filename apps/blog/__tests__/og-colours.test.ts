import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD } from '../lib/og';
import { tokenValue, withoutComments } from './token-sheet';

/**
 * The card's colours against `tokens.css`. satori reads no custom property, so
 * `lib/og.tsx` repeats the light theme by hand, and a copy nobody ties goes stale the
 * day the palette moves. Structural, not appearance: nothing here asks whether a
 * colour looks right, only whether it is still the token it restates.
 */
const OG = path.resolve(import.meta.dirname, '../lib/og.tsx');

/** A hex, a colour function, or a colour property given a string: `color: 'white'`. */
const COLOUR =
  /\b(?:color|\w+Color)\s*:\s*['"`][^'"`]*|#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\([^)]*\)/gi;

describe('CARD', () => {
  it('repeats the light value of the token each colour names', () => {
    // Arrange
    const tokens = {
      bg: tokenValue('--color-bg'),
      text: tokenValue('--color-text'),
      muted: tokenValue('--color-text-muted'),
      accent: tokenValue('--color-accent'),
      border: tokenValue('--color-border'),
    };

    // Act & Assert
    expect(CARD).toEqual(tokens);
  });

  it('holds every colour lib/og.tsx writes, so none is left without its token', () => {
    // Arrange
    const source = withoutComments(fs.readFileSync(OG, 'utf8'));

    // Act
    const written = source.match(COLOUR);

    // Assert
    expect(written).toEqual(Object.values(CARD));
  });
});
