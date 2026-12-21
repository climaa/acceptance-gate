import { describe, expect, it } from 'vitest';

import { capitalized, counted, plural } from '@/lib/words.ts';

describe('plural', () => {
  it('keeps the word for exactly one, and takes a plural of its own when given', () => {
    // Act
    const words = [plural(1, 'route'), plural(0, 'route'), plural(2, 'entry', 'entries')];

    // Assert
    expect(words).toEqual(['route', 'routes', 'entries']);
  });
});

describe('counted', () => {
  it('puts the number before its word', () => {
    // Act
    const counts = [counted(1, 'route'), counted(3, 'route'), counted(2, 'is', 'are')];

    // Assert
    expect(counts).toEqual(['1 route', '3 routes', '2 are']);
  });
});

describe('capitalized', () => {
  it('raises the first letter and leaves the rest as written', () => {
    // Act
    const words = [capitalized('dead surface'), capitalized('')];

    // Assert
    expect(words).toEqual(['Dead surface', '']);
  });
});
