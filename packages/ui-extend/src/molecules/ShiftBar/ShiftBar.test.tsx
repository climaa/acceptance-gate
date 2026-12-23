import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ShiftBar, shiftBarPlace } from './ShiftBar';

afterEach(cleanup);

const LINES = [0.1, 0.25];

describe('shiftBarPlace', () => {
  it.each([
    [0, '0%'],
    [0.1, '25%'],
    [0.25, '62.5%'],
    [0.4, '100%'],
    [0.462, '100%'],
    [-0.1, '0%'],
  ])('puts %s at %s of the axis', (value, place) => {
    // Act & Assert
    expect(shiftBarPlace(value)).toBe(place);
  });
});

describe('ShiftBar', () => {
  const parts = (container: HTMLElement, part: string) => [
    ...container.querySelectorAll<HTMLElement>(`.ds-shift-bar__${part}`),
  ];

  it('is hidden from a screen reader, whose figure stands beside it in words', () => {
    // Arrange & Act
    const { container } = render(
      <ShiftBar value={0.173} band="needs-work" lines={LINES} />,
    );

    // Assert
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws the bar to its value and a line, with its figure, at each limit', () => {
    // Arrange & Act
    const { container } = render(
      <ShiftBar value={0.173} band="needs-work" lines={LINES} />,
    );

    // Assert
    expect(parts(container, 'bar').map((bar) => bar.style.inlineSize)).toEqual([
      '43.25%',
    ]);
    expect(
      parts(container, 'line').map((l) => [l.textContent, l.style.insetInlineStart]),
    ).toEqual([
      ['0.1', '25%'],
      ['0.25', '62.5%'],
    ]);
  });

  it('draws no bar for a page that did not move', () => {
    // Arrange & Act
    const { container } = render(<ShiftBar value={0} band="good" lines={LINES} />);

    // Assert
    expect(parts(container, 'bar')).toEqual([]);
  });

  it.each([
    [0.4, 0],
    [0.401, 2],
  ])('cuts a bar at %s %i times: only past the axis’s end', (value, cuts) => {
    // Arrange & Act
    const { container } = render(<ShiftBar value={value} band="poor" lines={LINES} />);

    // Assert
    expect(parts(container, 'cut')).toHaveLength(cuts);
  });
});
