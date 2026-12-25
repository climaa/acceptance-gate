import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Pie, PieSwatch } from './Pie';

afterEach(cleanup);

const slices = (container: HTMLElement) =>
  [...container.querySelectorAll('path')].map((path) => path.getAttribute('class'));

describe('Pie', () => {
  it('draws one slice per part that counts something, in the order given', () => {
    // Act
    const { container } = render(
      <Pie
        slices={[
          { key: 'a', value: 3, tone: 'chart' },
          { key: 'b', value: 0, tone: 'chart-2' },
          { key: 'c', value: 1, tone: 'rest' },
        ]}
      />,
    );

    // Assert
    expect(slices(container)).toEqual([
      'ds-pie__slice ds-pie__slice--chart',
      'ds-pie__slice ds-pie__slice--rest',
    ]);
    expect(container.querySelectorAll('path')[1]!.getAttribute('d')).toBe(
      'M 50 50 L 0 50 A 50 50 0 0 1 50 0 Z',
    );
  });

  it('draws no slice over its ground when there is nothing to count', () => {
    // Act
    const { container } = render(
      <Pie slices={[{ key: 'a', value: 0, tone: 'chart' }]} />,
    );

    // Assert
    expect(slices(container)).toEqual([]);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('is smaller among other figures', () => {
    // Act
    const { container } = render(<Pie size="sm" slices={[]} />);

    // Assert
    expect(container.querySelector('svg')?.getAttribute('class')).toBe(
      'ds-pie ds-pie--sm',
    );
  });

  it('is hidden from assistive technology, as its swatches are', () => {
    // Act
    const { container } = render(
      <>
        <Pie slices={[]} className="mine" />
        <PieSwatch tone="chart-4" />
        <PieSwatch />
      </>,
    );

    // Assert
    const hidden = [...container.querySelectorAll('[aria-hidden="true"]')];
    expect(hidden.map((el) => el.getAttribute('class'))).toEqual([
      'ds-pie mine',
      'ds-pie-swatch ds-pie-swatch--chart-4',
      'ds-pie-swatch',
    ]);
  });
});
