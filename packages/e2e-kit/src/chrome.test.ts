import { afterEach, describe, expect, it, vi } from 'vitest';

import { settled } from './chrome';

/** A page whose animations are these: each one's state and when it would end. */
const pageWith = (...animations: { playState: string; endTime: number }[]) =>
  vi.stubGlobal('document', {
    getAnimations: () =>
      animations.map(({ playState, endTime }) => ({
        playState,
        effect: { getComputedTiming: () => ({ endTime }) },
        // What Chromium leaves behind for content it is not rendering.
        finished: new Promise(() => {}),
      })),
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a page axe may read', () => {
  it('waits for a transition still running', () => {
    // Arrange
    pageWith({ playState: 'running', endTime: 120 });

    // Act
    const ready = settled();

    // Assert
    expect(ready).toBe(false);
  });

  it('does not wait on one that is over, though its promise never settles', () => {
    // Arrange
    pageWith({ playState: 'finished', endTime: 120 });

    // Act
    const ready = settled();

    // Assert
    expect(ready).toBe(true);
  });

  it('does not wait for a loop that never ends', () => {
    // Arrange
    pageWith({ playState: 'running', endTime: Infinity });

    // Act
    const ready = settled();

    // Assert
    expect(ready).toBe(true);
  });
});
