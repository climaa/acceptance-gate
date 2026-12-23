import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';

import { accept } from '../commands.mjs';
import { EXIT } from '../policy.mjs';
import {
  CHROMIUM,
  ENV_PATH,
  HOST_ENV,
  ROOT,
  baselineAt,
  fakeGate,
  story,
} from './fixtures/fake-gate.mjs';

const STORIES = [story('atoms-button--primary')];
const KEYS = [
  'atoms__desktop__light__atoms-button--primary',
  'atoms__desktop__dark__atoms-button--primary',
];
const RETIRED = 'atoms__desktop__light__atoms-retired--story';

/** A real PNG: a white field with `ink` dark pixels along its top row, and one corner
 *  that differs by theme, so the theme sanity gate sees a live axis. */
const paint =
  ({ ink = 0, height = 100 } = {}) =>
  ({ key }) => {
    const image = new PNG({ width: 200, height });
    image.data.fill(255);
    for (let x = 0; x < ink; x += 1) image.data.set([0, 0, 0, 255], x * 4);
    if (key.includes('__dark__')) {
      image.data.set([0, 0, 255, 255], image.data.length - 4);
    }

    return new Uint8Array(PNG.sync.write(image));
  };

const committed = (keys = KEYS) =>
  Object.fromEntries(keys.map((key) => [key, paint()({ key })]));

describe('accept over baselines already committed', () => {
  it.each([
    ['identical', {}],
    ['a few pixels off, under the thresholds', { ink: 8 }],
  ])('leaves one that is %s as it is', async (_, shot) => {
    // Arrange
    const gate = fakeGate({
      stories: STORIES,
      baselines: committed(),
      shot: paint(shot),
    });

    // Act
    const { written, message } = await accept(gate, { rootDir: ROOT });

    // Assert
    expect(written).toEqual([]);
    expect(gate.writes.has(baselineAt(KEYS[0]))).toBe(false);
    expect(message).toBe(
      'accepted 2 baseline(s): 0 new, 0 changed, 2 unchanged, pruned 0',
    );
  });

  it.each([
    ['is over the thresholds', { ink: 100 }],
    ['changed size', { height: 101 }],
  ])('rewrites one whose screenshot %s', async (_, shot) => {
    // Arrange
    const gate = fakeGate({
      stories: STORIES,
      baselines: committed(),
      shot: paint(shot),
    });

    // Act
    const { written } = await accept(gate, { rootDir: ROOT });

    // Assert
    expect(written).toEqual(KEYS);
  });

  it('writes a story with no baseline yet beside the ones it keeps', async () => {
    // Arrange
    const gate = fakeGate({
      stories: STORIES,
      baselines: committed([KEYS[0]]),
      shot: paint(),
    });

    // Act
    const { written } = await accept(gate, { rootDir: ROOT });

    // Assert
    expect(written).toEqual([KEYS[1]]);
  });

  it('prunes an unclaimed one, but never under --filter', async () => {
    // Arrange
    const gateOf = () =>
      fakeGate({
        stories: STORIES,
        baselines: committed([...KEYS, RETIRED]),
        shot: paint(),
      });

    // Act
    const whole = await accept(gateOf(), { rootDir: ROOT });
    const filtered = await accept(gateOf(), { rootDir: ROOT, filter: 'button' });

    // Assert
    expect(whole.pruned).toEqual([RETIRED]);
    expect(filtered.pruned).toEqual([]);
  });

  it('counts one pixel as a change under VISUAL_DIFF_STRICT', async () => {
    // Arrange
    const gate = fakeGate({
      stories: STORIES,
      baselines: committed(),
      shot: paint({ ink: 1 }),
      env: { VISUAL_DIFF_STRICT: '1' },
    });

    // Act
    const { written } = await accept(gate, { rootDir: ROOT });

    // Assert
    expect(written).toEqual(KEYS);
  });

  it('restamps the host even when it keeps every one', async () => {
    // Arrange
    const gate = fakeGate({ stories: STORIES, baselines: committed(), shot: paint() });

    // Act
    await accept(gate, { rootDir: ROOT });

    // Assert
    expect(JSON.parse(String(gate.writes.get(ENV_PATH)))).toEqual({
      ...HOST_ENV,
      chromium: CHROMIUM,
    });
  });

  it('refuses a variant with an axe violation, by name, writing nothing', async () => {
    // Arrange
    const gate = fakeGate({
      stories: STORIES,
      result: { bucket: 'a11y', violations: [{ id: 'color-contrast', nodes: 22 }] },
    });

    // Act
    const { exitCode, message } = await accept(gate, { rootDir: ROOT });

    // Assert
    expect(exitCode).toBe(EXIT.broken);
    expect(message).toContain(`axe violations (${KEYS.join(', ')})`);
    expect(gate.writes.size).toBe(0);
  });
});
