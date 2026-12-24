import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ChevronGlyph } from './ChevronGlyph';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

/**
 * How far the stroke moves down the grid from its first arm to its tip: negative
 * points up, positive points down. Read from the relative path `m x y dx dy …`, so
 * a redrawn chevron passes and one that points the wrong way does not.
 */
const dropToTip = (container: HTMLElement) => {
  const drawn = container.querySelector('path')?.getAttribute('d') ?? '';
  return Number(drawn.match(/-?[\d.]+/g)?.[3]);
};

describe('ChevronGlyph', () => {
  it('points up while what it controls is open', () => {
    // Arrange & Act
    const { container } = render(<ChevronGlyph up />);

    // Assert
    expect(dropToTip(container)).toBeLessThan(0);
  });

  it('points down while what it controls is folded', () => {
    // Arrange & Act
    const { container } = render(<ChevronGlyph up={false} />);

    // Assert
    expect(dropToTip(container)).toBeGreaterThan(0);
  });
});
