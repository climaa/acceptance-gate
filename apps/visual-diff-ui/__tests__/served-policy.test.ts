// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { describe, expect, it } from 'vitest';
import {
  CAPTURE_THEMES,
  LOCALES,
  REVIEW_ONLY_TAG,
  REVIEW_THEMES,
  STORYBOOK_ROOTS,
  storybookRoots,
} from '../lib/served-policy';

describe('storybookRoots', () => {
  const declared = [{ static: 'apps/storybook/storybook-static', devPort: 6006 }];

  it("keeps the policy's own STORYBOOKS when it declares them", () => {
    // Act
    const roots = storybookRoots(declared, [
      { filter: '@x/storybook', static: 'elsewhere', devPort: 9999 },
    ]);

    // Assert
    expect(roots).toBe(declared);
  });

  // Inventory C5: torn's policy has no STORYBOOKS; its config names the ports.
  it('builds roots from the config entries when the policy has none', () => {
    // Act
    const roots = storybookRoots(undefined, [
      { filter: '@torn/storybook', static: 'a', devPort: 6006 },
      {
        filter: '@torn/storybook-native',
        static: 'b',
        script: 'build-storybook',
        devPort: 6007,
        idPrefixes: ['native-'],
        viewport: 'mobile2',
      },
    ]);

    // Assert
    expect(roots).toEqual([
      { static: 'a', devPort: 6006 },
      {
        static: 'b',
        devPort: 6007,
        idPrefixes: ['native-'],
        globals: ['viewport.value:mobile2'],
      },
    ]);
  });

  it('has no root, so no link, when neither names a port', () => {
    expect(storybookRoots(undefined, [{ filter: '@x/storybook', static: 'a' }])).toEqual(
      [],
    );
  });
});

describe("this repository's own policy, read through the shim", () => {
  it('reads its LOCALES and STORYBOOKS as declared', () => {
    expect(LOCALES).toEqual(['en']);
    expect(STORYBOOK_ROOTS[0]?.devPort).toBe(6006);
  });

  // Inventory C2: the parent's policy declares no tag; every child names it so.
  it('reads the review-only tag every child names, by default', () => {
    expect(REVIEW_ONLY_TAG).toBe('visual-diff:review-only');
  });

  // Inventory C3: only trucutru declares review themes; the parent captures its
  // own two looks and nothing else.
  it('has no review themes, so a capture is its own themes alone', () => {
    expect(REVIEW_THEMES).toEqual([]);
    expect(CAPTURE_THEMES).toEqual(['light', 'dark']);
  });
});
