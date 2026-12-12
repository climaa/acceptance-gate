import { describe, expect, it } from 'vitest';
import { TOUR } from '@/content/tour';
import { stepSeconds, tourSeconds } from '@/lib/duration';
import {
  atSpeed,
  isRunning,
  nextSpeed,
  openAt,
  parseStep,
  reduce,
  tick,
  timeline,
  view,
  withStep,
  type PlaybackState,
} from '@/lib/playback';

/**
 * §7.5's playback, as pure state: pacing scaled by speed with its 2.4 s floor,
 * a press to play, a pause while focus is held, reduced motion stepping only,
 * and `?step=n` read and written.
 */

/** Two steps: 3 s + 5 s, then one 4 s callout. */
const HOLDS = [[3, 5], [4]];

const playing = (over: Partial<PlaybackState> = {}): PlaybackState => ({
  ...openAt(1, true),
  ...over,
});

describe('pacing', () => {
  it('holds each callout for its §7.5 time at 1×, step by step as the tour sums', () => {
    // Arrange: the console tour as written.

    // Act
    const holds = timeline(TOUR);

    // Assert
    expect(holds.map((step) => step.length)).toEqual(
      TOUR.map((step) => step.callouts.length),
    );
    holds.forEach((step, index) =>
      expect(step.reduce((a, b) => a + b, 0)).toBeCloseTo(stepSeconds(TOUR[index]!), 9),
    );
  });

  it('plays a hold in half the time at 2×', () => {
    // Arrange
    const seconds = 8.2;

    // Act
    const at1 = atSpeed(seconds, 1);
    const at2 = atSpeed(seconds, 2);

    // Assert
    expect(at1).toBe(8.2);
    expect(at2).toBe(4.1);
  });

  it('never holds a callout under 2.4 s at 1×, so 1.2 s at 2×', () => {
    // Arrange: a one-word label and no lede.
    const [[hold]] = timeline([{ lede: '', callouts: [{ label: 'Pause' }] }]) as [
      [number],
    ];

    // Act
    const at2 = atSpeed(hold, 2);

    // Assert
    expect(hold).toBe(2.4);
    expect(at2).toBe(1.2);
  });

  it('moves twice as far through the tour per second at 2× as at 1×', () => {
    // Arrange
    const at1 = playing();
    const at2 = playing({ speed: 2 });

    // Act
    const after1 = tick(at1, HOLDS, 2);
    const after2 = tick(at2, HOLDS, 2);

    // Assert: 2 s in at 1×; 4 s in, so the second callout's first second, at 2×.
    expect([after1.callout, after1.into]).toEqual([1, 2]);
    expect([after2.callout, after2.into]).toEqual([2, 1]);
  });

  it('walks the speed control 1×, 1.5×, 2× and round again', () => {
    // Arrange
    const start = 1 as const;

    // Act
    const walk = [nextSpeed(start), nextSpeed(nextSpeed(start)), nextSpeed(2)];

    // Assert
    expect(walk).toEqual([1.5, 2, 1]);
  });

  it('shows the time at the speed: elapsed and total both scaled', () => {
    // Arrange: 2 s into step 2 at 2×.
    const state = playing({ step: 2, into: 2, speed: 2 });

    // Act
    const { elapsed, total, progress, current } = view(state, HOLDS);

    // Assert
    expect(elapsed).toBe(5);
    expect(total).toBe(6);
    expect(progress).toBe(0.5);
    expect(current).toBe(1);
  });

  it('times the console tour at its computed total', () => {
    // Arrange
    const holds = timeline(TOUR);

    // Act
    const { total } = view(openAt(1, false), holds);

    // Assert
    expect(total).toBeCloseTo(tourSeconds(TOUR), 9);
  });
});

describe('the state machine', () => {
  it('advances callout by callout, then into the next step', () => {
    // Arrange
    const state = playing();

    // Act
    const after = tick(state, HOLDS, 8.5);

    // Assert
    expect([after.step, after.callout, after.into]).toEqual([2, 1, 0.5]);
  });

  it('stops paused at the end of the tour, and Play there starts it over', () => {
    // Arrange
    const ended = tick(playing(), HOLDS, 100);

    // Act
    const again = reduce(ended, HOLDS, { type: 'playPause' });

    // Assert
    expect([ended.step, ended.callout, ended.playing]).toEqual([2, 1, false]);
    expect(view(ended, HOLDS).progress).toBe(1);
    expect([again.step, again.callout, again.into, again.playing]).toEqual([
      1,
      1,
      0,
      true,
    ]);
  });

  it('does not move while paused', () => {
    // Arrange
    const paused = openAt(1, false);

    // Act
    const after = tick(paused, HOLDS, 10);

    // Assert
    expect(after).toBe(paused);
  });

  it('holds still while focus is in the player, and moves again when it leaves', () => {
    // Arrange
    const focused = reduce(playing(), HOLDS, { type: 'focus', holds: true });

    // Act
    const whileHeld = tick(focused, HOLDS, 2);
    const released = tick(
      reduce(focused, HOLDS, { type: 'focus', holds: false }),
      HOLDS,
      2,
    );

    // Assert: held is a pause, not a stop: still playing, just not running.
    expect(whileHeld.into).toBe(0);
    expect(focused.playing).toBe(true);
    expect(isRunning(focused)).toBe(false);
    expect(released.into).toBe(2);
  });

  it('under reduced motion never advances on its own, and steps on a press', () => {
    // Arrange
    const reduced = reduce(playing(), HOLDS, { type: 'reducedMotion', reduce: true });

    // Act
    const later = tick(reduced, HOLDS, 60);
    const stepped = reduce(later, HOLDS, { type: 'next' });

    // Assert
    expect([later.step, later.callout, later.into]).toEqual([1, 1, 0]);
    expect([stepped.step, stepped.callout]).toEqual([2, 1]);
  });

  it('steps next and previous within the tour, each from its first callout', () => {
    // Arrange
    const midway = playing({ callout: 2, into: 1 });

    // Act
    const next = reduce(midway, HOLDS, { type: 'next' });
    const past = reduce(next, HOLDS, { type: 'next' });
    const back = reduce(reduce(midway, HOLDS, { type: 'previous' }), HOLDS, {
      type: 'previous',
    });

    // Assert
    expect([next.step, next.callout, next.into]).toEqual([2, 1, 0]);
    expect(past.step).toBe(2);
    expect([back.step, back.callout, back.into]).toEqual([1, 1, 0]);
  });

  it('toggles play, pause and captions, and keeps sound off', () => {
    // Arrange
    const state = playing();

    // Act
    const paused = reduce(state, HOLDS, { type: 'playPause' });
    const uncaptioned = reduce(state, HOLDS, { type: 'captions' });
    const sound = reduce(state, HOLDS, { type: 'sound' });
    const faster = reduce(state, HOLDS, { type: 'speed' });

    // Assert
    expect(paused.playing).toBe(false);
    expect(uncaptioned.captions).toBe(false);
    expect(sound.sound).toBe(false);
    expect(faster.speed).toBe(1.5);
  });

  it('opens with captions on, no sound, at 1×, on the step asked for', () => {
    // Arrange
    const step = 3;

    // Act
    const opened = openAt(step, false);

    // Assert
    expect(opened).toMatchObject({
      step: 3,
      callout: 1,
      into: 0,
      playing: false,
      captions: true,
      sound: false,
      speed: 1,
    });
  });
});

describe('the address', () => {
  it.each([
    ['', undefined],
    ['?other=1', undefined],
    ['?step=3', 3],
    ['?step=5', 5],
    ['?step=0', 1],
    ['?step=6', 1],
    ['?step=-2', 1],
    ['?step=2.5', 1],
    ['?step=abc', 1],
    ['?step=', 1],
  ])('reads %j as step %s of five', (search, expected) => {
    // Arrange
    const steps = 5;

    // Act
    const step = parseStep(search, steps);

    // Assert
    expect(step).toBe(expected);
  });

  it('writes the step into the address, keeping every other parameter as written', () => {
    // Arrange
    const href = '/start?va-disable=1&globals=colorScheme:dark#top';

    // Act
    const written = withStep(href, 3);
    const rewritten = withStep(written, 4);

    // Assert
    expect(written).toBe('/start?va-disable=1&globals=colorScheme:dark&step=3#top');
    expect(rewritten).toBe('/start?va-disable=1&globals=colorScheme:dark&step=4#top');
  });

  it('takes the step away, and the question mark with it when nothing is left', () => {
    // Arrange
    const alone = '/start?step=2';
    const among = '/start?a=1&step=2';

    // Act
    const bare = withStep(alone, undefined);
    const kept = withStep(among, undefined);

    // Assert
    expect(bare).toBe('/start');
    expect(kept).toBe('/start?a=1');
  });
});
