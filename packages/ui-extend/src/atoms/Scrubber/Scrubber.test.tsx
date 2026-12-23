import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Scrubber } from './Scrubber';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

const segmentsOf = (scrubber: HTMLElement) =>
  Array.from(scrubber.querySelectorAll<HTMLElement>('.ds-scrubber__segment'));

const fillOf = (segment: HTMLElement) =>
  segment.querySelector<HTMLElement>('.ds-scrubber__elapsed');

describe('Scrubber', () => {
  it('draws one segment per tour step', () => {
    // Arrange
    render(<Scrubber current={1} progress={0} steps={5} />);

    // Act
    const segments = segmentsOf(screen.getByRole('progressbar'));

    // Assert
    expect(segments).toHaveLength(5);
  });

  it('follows a different step count from its props', () => {
    // Arrange
    render(<Scrubber current={1} progress={0} steps={3} />);

    // Act
    const segments = segmentsOf(screen.getByRole('progressbar'));

    // Assert
    expect(segments).toHaveLength(3);
  });

  it('fills the steps before the current one and leaves the ones after it pending', () => {
    // Arrange
    render(<Scrubber current={3} progress={0.43} steps={5} />);

    // Act
    const states = segmentsOf(screen.getByRole('progressbar')).map(
      (segment) => segment.dataset.state,
    );

    // Assert
    expect(states).toEqual(['done', 'done', 'current', 'pending', 'pending']);
  });

  it('fills the current segment to the progress it is given', () => {
    // Arrange
    render(<Scrubber current={3} progress={0.43} steps={5} />);

    // Act
    const current = segmentsOf(screen.getByRole('progressbar'))[2];

    // Assert
    expect(fillOf(current!)?.style.width).toBe('43%');
  });

  it('moves the fill only when the progress prop changes, holding no timer of its own', () => {
    // Arrange
    const { rerender } = render(<Scrubber current={2} progress={0.1} steps={5} />);

    // Act
    rerender(<Scrubber current={2} progress={0.6} steps={5} />);
    const current = segmentsOf(screen.getByRole('progressbar'))[1];

    // Assert
    expect(fillOf(current!)?.style.width).toBe('60%');
  });

  it('draws no fill in a done or pending segment', () => {
    // Arrange
    render(<Scrubber current={3} progress={0.43} steps={5} />);

    // Act
    const segments = segmentsOf(screen.getByRole('progressbar'));

    // Assert
    expect(fillOf(segments[0]!)).toBeNull();
    expect(fillOf(segments[4]!)).toBeNull();
  });

  it.each([
    [-0.5, '0%'],
    [1.5, '100%'],
    [Number.NaN, '0%'],
  ])('clamps an out-of-range progress of %s to %s', (progress, width) => {
    // Arrange
    render(<Scrubber current={1} progress={progress} steps={2} />);

    // Act
    const current = segmentsOf(screen.getByRole('progressbar'))[0];

    // Assert
    expect(fillOf(current!)?.style.width).toBe(width);
  });

  it('is a progress bar named for the tour by default', () => {
    // Arrange
    render(<Scrubber current={1} progress={0} steps={5} />);

    // Act
    const scrubber = screen.getByRole('progressbar', { name: 'Tour progress' });

    // Assert
    expect(scrubber).toBeTruthy();
  });

  it('takes the accessible name the caller gives it', () => {
    // Arrange
    render(<Scrubber current={1} label="Playback" progress={0} steps={5} />);

    // Act
    const scrubber = screen.getByRole('progressbar', { name: 'Playback' });

    // Assert
    expect(scrubber).toBeTruthy();
  });

  it('reports how far through the whole tour it is on a 0–100 range', () => {
    // Arrange
    render(<Scrubber current={3} progress={0.5} steps={5} />);

    // Act
    const scrubber = screen.getByRole('progressbar');

    // Assert
    expect(scrubber.getAttribute('aria-valuemin')).toBe('0');
    expect(scrubber.getAttribute('aria-valuemax')).toBe('100');
    expect(scrubber.getAttribute('aria-valuenow')).toBe('50');
  });

  it('says which step is playing in words, not by the fill alone', () => {
    // Arrange
    render(<Scrubber current={3} progress={0.43} steps={5} />);

    // Act
    const scrubber = screen.getByRole('progressbar');

    // Assert
    expect(scrubber.getAttribute('aria-valuetext')).toBe('Step 3 of 5');
  });

  it.each([
    [0, 1],
    [9, 5],
  ])('clamps a current step of %s into the tour, to step %s', (current, said) => {
    // Arrange
    render(<Scrubber current={current} progress={0} steps={5} />);

    // Act
    const scrubber = screen.getByRole('progressbar');

    // Assert
    expect(scrubber.getAttribute('aria-valuetext')).toBe(`Step ${said} of 5`);
  });

  it('appends a caller-supplied className', () => {
    // Arrange
    render(<Scrubber className="u-mt-2" current={1} progress={0} steps={5} />);

    // Act
    const scrubber = screen.getByRole('progressbar');

    // Assert
    expect(scrubber.className).toBe('ds-scrubber u-mt-2');
  });
});
