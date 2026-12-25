import { describe, expect, it } from 'vitest';

import { UI_TIERS, tierOf } from '../policy.mjs';

describe('tierOf in packages/ui-extend', () => {
  it('derives the tier from a story path in each tier folder', () => {
    // Arrange
    const paths = UI_TIERS.map(
      (tier) => `../../packages/ui-extend/src/${tier}/Widget/Widget.stories.tsx`,
    );

    // Act
    const tiers = paths.map((path) => tierOf(path));

    // Assert
    expect(tiers).toEqual(UI_TIERS);
  });

  it('returns null for a file outside the tier folders', () => {
    // Arrange
    const path = 'packages/ui-extend/src/theme/Palette.stories.tsx';

    // Act
    const tier = tierOf(path);

    // Assert
    expect(tier).toBeNull();
  });
});
