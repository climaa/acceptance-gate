import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GapPills, gapAxis, gapPillLayout, sortByCount } from './GapPills';

afterEach(cleanup);

const GAPS = [
  { dimension: 'code', label: 'code', count: 9 },
  { dimension: 'acceptance', label: 'accept.', count: 2 },
  { dimension: 'visual', label: 'visual', count: 12 },
  { dimension: 'health', label: 'health', count: 0 },
] as const;

describe('sortByCount', () => {
  it('puts the dimension with the most gaps first', () => {
    // Arrange & Act
    const sorted = sortByCount([...GAPS]);

    // Assert
    expect(sorted.map((gap) => gap.count)).toEqual([12, 9, 2, 0]);
  });

  it('keeps the given order between equal counts', () => {
    // Arrange & Act
    const sorted = sortByCount([
      { dimension: 'code', label: 'code', count: 3 },
      { dimension: 'visual', label: 'visual', count: 3 },
    ]);

    // Assert
    expect(sorted.map((gap) => gap.label)).toEqual(['code', 'visual']);
  });

  it('leaves its input as it was', () => {
    // Arrange
    const input = [...GAPS];

    // Act
    sortByCount(input);

    // Assert
    expect(input.map((gap) => gap.count)).toEqual([9, 2, 12, 0]);
  });
});

describe('gapAxis', () => {
  it('splits the axis into three equal steps up to the largest count', () => {
    // Arrange & Act & Assert
    expect(gapAxis([12, 9, 2, 0])).toEqual([0, 4, 8, 12]);
  });

  it('rounds the step up to a whole gap so the top tick clears the tallest pill', () => {
    // Arrange & Act & Assert
    expect(gapAxis([10])).toEqual([0, 4, 8, 12]);
  });

  it('keeps a step of one when there are no gaps at all', () => {
    // Arrange & Act & Assert
    expect(gapAxis([0, 0])).toEqual([0, 1, 2, 3]);
  });
});

describe('gapPillLayout', () => {
  const layout = gapPillLayout([12, 9, 2, 0]);

  it('centres one column per count across the plot', () => {
    // Assert (laid out once, above)
    expect(layout.pills.map((pill) => pill.x)).toEqual([57.5, 116.5, 175.5, 234.5]);
  });

  it('grows each pill up from the baseline in proportion to its count', () => {
    // Assert (laid out once, above)
    expect(layout.pills.map((pill) => pill.height)).toEqual([160, 120, 160 / 6, 10]);
    expect(layout.pills.map((pill) => pill.y + pill.height)).toEqual([
      176, 176, 176, 176,
    ]);
  });

  it('draws a zero as a dot, never as nothing', () => {
    // Assert (laid out once, above)
    expect(layout.pills[3]).toMatchObject({ height: 10, y: 166 });
  });

  it('places the gridlines from the baseline up to the top of the plot', () => {
    // Assert (laid out once, above)
    expect(layout.ticks).toEqual([
      { value: 0, y: 176, share: 0 },
      { value: 4, y: 176 - 160 / 3, share: 1 / 3 },
      { value: 8, y: 176 - 320 / 3, share: 2 / 3 },
      { value: 12, y: 16, share: 1 },
    ]);
  });

  it('gives each pill its count as a share of the axis, for any plot height', () => {
    // Assert (laid out once, above)
    expect(layout.pills.map((pill) => pill.share)).toEqual([1, 0.75, 1 / 6, 0]);
  });
});

/** Each column's band, in the chart's (descending) order. */
const bands = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>('.ds-gap-pills__band'),
];

describe('GapPills', () => {
  it('names every count for assistive tech, the largest first', () => {
    // Arrange & Act
    render(<GapPills gaps={[...GAPS]} />);

    // Assert
    expect(
      screen.getByRole('img', {
        name: 'Gaps per dimension: visual 12, code 9, accept. 2, health 0',
      }),
    ).toBeTruthy();
  });

  it('draws each pill in its dimension hue, in descending order', () => {
    // Arrange & Act
    const { container } = render(<GapPills gaps={[...GAPS]} />);

    // Assert
    const hues = [...container.querySelectorAll('.ds-gap-pills__pill')].map((pill) =>
      [...pill.classList].find((c) => c.startsWith('ds-gap-pills__pill--')),
    );
    expect(hues).toEqual([
      'ds-gap-pills__pill--chart-2',
      'ds-gap-pills__pill--chart',
      'ds-gap-pills__pill--chart-3',
      'ds-gap-pills__pill--chart-4',
    ]);
  });

  it('hands each pill and gridline its share for the CSS to scale', () => {
    // Arrange & Act
    const { container } = render(<GapPills gaps={[...GAPS]} />);

    // Assert
    const shareOf = (selector: string) =>
      [...container.querySelectorAll<HTMLElement>(selector)].map((el) =>
        el.style.getPropertyValue('--share'),
      );
    expect(shareOf('.ds-gap-pills__pill')).toEqual(['1', '0.75', `${1 / 6}`, '0']);
    expect(shareOf('.ds-gap-pills__grid')).toEqual(['0', `${1 / 3}`, `${2 / 3}`, '1']);
  });

  it('marks only the active dimension’s band, centred on its pill', () => {
    // Arrange & Act
    const { container } = render(<GapPills gaps={[...GAPS]} active="code" />);

    // Assert
    const marked = bands(container).map((band) => band.hasAttribute('data-active'));
    expect(marked).toEqual([false, true, false, false]);
    expect(bands(container)[1]!.style.left).toBe('116.5px');
  });

  it('reports a column’s dimension on pointer enter, and null on leave', () => {
    // Arrange
    const onActiveChange = vi.fn();
    const { container } = render(
      <GapPills gaps={[...GAPS]} onActiveChange={onActiveChange} />,
    );
    const visual = bands(container)[0]!;

    // Act
    fireEvent.pointerEnter(visual);
    fireEvent.pointerLeave(visual);

    // Assert
    expect(onActiveChange.mock.calls).toEqual([['visual'], [null]]);
  });
});
