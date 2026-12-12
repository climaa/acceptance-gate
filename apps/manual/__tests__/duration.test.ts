import { describe, expect, it } from 'vitest';
import { TOUR } from '@/content/tour';
import { calloutSeconds, stepSeconds, tourSeconds, wordCount } from '@/lib/duration';

/**
 * §7.5's pacing, per callout: `max(2.4 s, (label words + lede words /
 * callouts) × 60 / 185)`. A step is its callouts' sum, a tour its steps'.
 */
describe('how long a tour plays', () => {
  it('counts words as runs of anything but whitespace', () => {
    // Arrange
    const text = '  One count — per\tbucket \n';

    // Act
    const words = wordCount(text);

    // Assert
    expect(words).toBe(5);
  });

  it('reads a callout at 185 words a minute, with its share of the lede', () => {
    // Arrange: a 6-word label, a 39-word lede shared by 2 callouts.
    const label = 'The two sets this report compares';

    // Act
    const seconds = calloutSeconds(label, 39, 2);

    // Assert: (6 + 19.5) × 60 / 185
    expect(seconds).toBeCloseTo(8.27, 2);
  });

  it('never holds a callout under 2.4 s', () => {
    // Arrange: one word, no lede.

    // Act
    const seconds = calloutSeconds('Pause', 0, 1);

    // Assert
    expect(seconds).toBe(2.4);
  });

  it('sums a step over its callouts, each with its share of the lede', () => {
    // Arrange: 4 + 6 label words, a 39-word lede.
    const step = {
      lede: Array.from({ length: 39 }, () => 'word').join(' '),
      callouts: [
        { label: 'One count per bucket' },
        { label: 'The two sets this report compares' },
      ],
    };

    // Act
    const seconds = stepSeconds(step);

    // Assert: (4 + 19.5 + 6 + 19.5) × 60 / 185
    expect(seconds).toBeCloseTo((49 * 60) / 185, 6);
  });

  it('gives a step with no callout the lede alone, held at least 2.4 s', () => {
    // Arrange
    const step = { lede: 'Short.', callouts: [] };

    // Act
    const seconds = stepSeconds(step);

    // Assert
    expect(seconds).toBe(2.4);
  });

  it('sums a tour over its steps', () => {
    // Arrange
    const steps = [
      { lede: 'Short.', callouts: [] },
      { lede: 'Also short.', callouts: [{ label: 'Here' }] },
    ];

    // Act
    const seconds = tourSeconds(steps);

    // Assert
    expect(seconds).toBe(4.8);
  });

  it('puts the console tour at 93.4 s, step by step', () => {
    // Arrange: the tour as content/tour.ts writes it, eleven callouts over five steps.

    // Act
    const seconds = TOUR.map(stepSeconds);

    // Assert
    expect(seconds.map((one) => Number(one.toFixed(1)))).toEqual([
      16.5, 22.7, 15.9, 19.5, 18.8,
    ]);
    expect(tourSeconds(TOUR)).toBeCloseTo(93.4, 1);
  });
});
