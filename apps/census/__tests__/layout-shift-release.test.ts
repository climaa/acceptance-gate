import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONDITIONS, type HeldImage } from '@/lib/collect/layout-shift.ts';

import { createFreeRelease, createRelease } from '../scripts/layout-shift/release.mjs';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** When each promise settles, in milliseconds from now. */
function timed(promises: Record<string, Promise<unknown>>) {
  const started = Date.now();
  const at: Record<string, number> = {};
  for (const [name, promise] of Object.entries(promises))
    void promise.then(() => (at[name] = Date.now() - started));
  return at;
}

const drawn = (image: Partial<HeldImage> = {}): HeldImage => ({
  box: true,
  reserved: false,
  inView: true,
  top: 0,
  ...image,
});
const NOTHING = new Map<string, HeldImage>();

describe('createRelease', () => {
  it('holds data for the delay', async () => {
    // Arrange
    const release = createRelease();

    // Act
    const at = timed({ data: release.data() });
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(at).toEqual({ data: CONDITIONS.delay });
  });

  it('lets a second font go with the first', async () => {
    // Arrange
    const release = createRelease();
    release.look(NOTHING);

    // Act
    const first = release.font();
    await vi.advanceTimersByTimeAsync(300);
    const at = timed({ first, second: release.font() });
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(at).toEqual({ first: 200, second: 200 });
  });

  it('holds fonts and late HTML until the page has painted', async () => {
    // Arrange
    const release = createRelease();

    // Act
    const at = timed({ font: release.font(), html: release.html() });
    await vi.advanceTimersByTimeAsync(2000);
    release.look(NOTHING);
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(at).toEqual({ font: 2000, html: 2000 + CONDITIONS.htmlAfterFonts });
    expect(release.wentTooSoon()).toBe(false);
  });

  it('gives up waiting for a paint that does not come, and says so', async () => {
    // Arrange
    const release = createRelease();

    // Act
    const at = timed({ html: release.html() });
    await vi.advanceTimersByTimeAsync(60_000);

    // Assert
    expect(at).toEqual({ html: CONDITIONS.lateHtml + CONDITIONS.paintWait });
    expect(release.wentTooSoon()).toBe(true);
  });

  it('lets late HTML go after its own delay when the page asks for no font', async () => {
    // Arrange
    const release = createRelease();
    release.look(NOTHING);

    // Act
    const at = timed({ html: release.html() });
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(at).toEqual({ html: CONDITIONS.lateHtml });
  });

  it('lets an image whose space is kept go at the first look', async () => {
    // Arrange
    const release = createRelease();

    // Act
    const at = timed({ image: release.image('/a.png') });
    release.look(new Map([['/a.png', drawn({ reserved: true })]]));
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(at).toEqual({ image: CONDITIONS.delay });
    expect(release.held()).toEqual([]);
  });

  it('lets an image with no box go at the second look: it may be about to get one', async () => {
    // Arrange
    const release = createRelease();

    // Act
    const at = timed({ image: release.image('/hidden.png') });
    release.look(NOTHING);
    await vi.advanceTimersByTimeAsync(1000);
    const held = release.waiting();
    release.look(NOTHING);
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(held).toEqual(['/hidden.png']);
    expect(at).toEqual({ image: 1000 + CONDITIONS.delay });
  });

  it('holds a late image, every load of it, until it is placed', async () => {
    // Arrange
    const release = createRelease();
    const images = new Map([['/late.png', drawn()]]);

    // Act
    const at = timed({
      one: release.image('/late.png'),
      two: release.image('/late.png'),
    });
    for (let look = 0; look < 5; look += 1) release.look(images);
    await vi.advanceTimersByTimeAsync(3000);
    const held = release.isHeld('/late.png');
    release.place('/late.png');
    release.look(images);
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(held).toBe(true);
    expect(at).toEqual({
      one: 3000 + CONDITIONS.delay,
      two: 3000 + CONDITIONS.delay,
    });
    expect(release.images()).toBe(images);
    expect(release.looks()).toBe(6);
  });

  it('holds the stylesheets only when it is told to', async () => {
    // Arrange
    const held = createRelease({ styles: 800 });
    const free = createRelease();

    // Act
    const at = timed({ held: held.style(), free: free.style() });
    await vi.advanceTimersByTimeAsync(5000);

    // Assert
    expect(at).toEqual({ held: 800, free: 0 });
  });
});

describe('createFreeRelease', () => {
  it('holds nothing, and has nothing to say of the page', async () => {
    // Arrange
    const release = createFreeRelease();

    // Act
    const at = timed({
      data: release.data(),
      style: release.style(),
      font: release.font(),
      html: release.html(),
      image: release.image(),
    });
    release.look();
    release.place();
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(at).toEqual({ data: 0, style: 0, font: 0, html: 0, image: 0 });
    expect([
      release.looks(),
      release.wentTooSoon(),
      release.waiting(),
      release.held(),
    ]).toEqual([0, false, [], []]);
    expect([release.isHeld(), release.images().size]).toEqual([false, 0]);
  });
});
