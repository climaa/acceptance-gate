import { describe, expect, it } from 'vitest';

import { resolveTheme, THEME_SCRIPT } from '@/app/theme';

/**
 * One rule, two encodings: the string the layout inlines into `<head>`, and the
 * function `app/global-error.tsx` calls on mount. They are run against the same
 * inputs and compared, as apps/manual/__tests__/theme.test.ts does and says why.
 */

type Store = { getItem: (key: string) => string | null };

/** What the inline script writes to `<html>`: 'dark', or nothing at all. */
function runScript(store: Store): string | undefined {
  const documentElement = { dataset: {} as Record<string, string> };

  new Function('localStorage', 'document', THEME_SCRIPT)(store, { documentElement });

  return documentElement.dataset.theme;
}

/** The same answer from the function, in the script's vocabulary. */
function runFunction(store: Store): string | undefined {
  const original = globalThis.localStorage;

  Object.defineProperty(globalThis, 'localStorage', {
    value: store,
    configurable: true,
  });

  try {
    return resolveTheme() === 'dark' ? 'dark' : undefined;
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: original,
      configurable: true,
    });
  }
}

const STORES: [name: string, store: Store][] = [
  ['a stored dark choice', { getItem: () => 'dark' }],
  ['a stored light choice', { getItem: () => 'light' }],
  ['no choice yet', { getItem: () => null }],
  [
    'storage that throws, as in private mode',
    {
      getItem: () => {
        throw new Error('SecurityError');
      },
    },
  ],
  ['a value neither the toggle nor this app wrote', { getItem: () => 'sepia' }],
];

describe('the two encodings of the theme rule agree', () => {
  it.each(STORES)('%s', (_name, store) => {
    // Arrange
    const script = runScript(store);

    // Act
    const resolved = runFunction(store);

    // Assert
    expect(resolved).toBe(script);
  });
});

describe('THEME_SCRIPT', () => {
  it.each([
    ['dark', 'dark'],
    ['light', undefined],
    [null, undefined],
  ])('with %s stored, writes %s', (stored, written) => {
    // Arrange
    const store = { getItem: () => stored };

    // Act
    const theme = runScript(store);

    // Assert
    expect(theme).toBe(written);
  });

  it('never consults prefers-color-scheme', () => {
    // Arrange & Act & Assert
    expect(THEME_SCRIPT).not.toContain('matchMedia');
  });
});
