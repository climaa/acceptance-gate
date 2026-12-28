// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DimensionLinkProvider,
  LinkedCoverageList,
  LinkedGapPills,
  LinkedTable,
  dimensionOf,
  rowsOf,
  type LinkedRow,
} from '@/components/DimensionLink';

const ROWS: LinkedRow[] = [
  { key: 'code', of: 'code', cells: ['Code', 'lines covered', '31'] },
  {
    key: 'visual',
    of: 'visual',
    cells: ['Visual', 'stories · routes · boards', '60 / 106'],
  },
  {
    key: 'unstoried',
    of: 'visual',
    cells: ['Visual', 'components without a story', '21'],
  },
  { key: 'health', of: 'health', cells: ['Health', 'fallow score', '84.7'] },
];

const COVERAGE = (['code', 'visual', 'acceptance', 'health'] as const).map(
  (dimension) => ({ dimension, name: dimension, value: 50 }),
);

const GAPS = (['code', 'visual', 'acceptance', 'health'] as const).map((dimension) => ({
  dimension,
  label: dimension,
  count: 3,
}));

const COLUMNS = [{ header: 'Dimension' }, { header: 'Metric' }, { header: 'Value' }];

/** React's enter and leave are read off `pointerover` / `pointerout`. */
const pointer = (type: 'pointerover' | 'pointerout', element: Element) =>
  act(() => {
    element.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: null }));
  });

describe('the rows a dimension owns', () => {
  it('keys every row that reads the dimension', () => {
    // Act & Assert
    expect(rowsOf(ROWS, 'visual')).toEqual(['visual', 'unstoried']);
  });

  it('keys none when nothing is active', () => {
    // Act & Assert
    expect(rowsOf(ROWS, null)).toEqual([]);
  });

  it('reads a row back to its dimension, and nothing to none', () => {
    // Act & Assert
    expect(dimensionOf(ROWS, 'unstoried')).toBe('visual');
    expect(dimensionOf(ROWS, null)).toBeNull();
  });
});

/**
 * The home's coverage bars, gaps chart and metrics table share one active
 * dimension: pointing at it in any of the three draws it in all three.
 */
describe('DimensionLinkProvider', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const linked = () =>
    act(() =>
      root.render(
        createElement(
          DimensionLinkProvider,
          null,
          createElement(LinkedCoverageList, { title: 'Coverage', rows: COVERAGE }),
          createElement(LinkedGapPills, { gaps: GAPS }),
          createElement(LinkedTable, { label: 'Metrics', columns: COLUMNS, rows: ROWS }),
        ),
      ),
    );

  const active = (selector: string) =>
    [...host.querySelectorAll(`${selector}[data-active]`)].length;
  const bars = () => [...host.querySelectorAll('.ds-coverage-list__row')];
  const tableRows = () => [...host.querySelectorAll('tbody tr')];

  it('draws nothing active until something is pointed at', () => {
    // Arrange & Act
    linked();

    // Assert
    expect(host.querySelectorAll('[data-active]')).toHaveLength(0);
  });

  it('lights a dimension in all three when its bar takes focus', () => {
    // Arrange
    linked();

    // Act
    act(() => (bars()[1] as HTMLElement).focus());

    // Assert
    expect(bars()[1]?.hasAttribute('data-active')).toBe(true);
    expect(active('.ds-gap-pills__band')).toBe(1);
    expect(tableRows().map((row) => row.hasAttribute('data-active'))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('lights the bar and the pill of the row the pointer is on, and clears on leave', () => {
    // Arrange
    linked();

    // Act
    pointer('pointerover', tableRows()[3]!);
    const during = [active('.ds-coverage-list__row'), active('.ds-gap-pills__band')];
    const lit = bars()[3]?.hasAttribute('data-active');
    pointer('pointerout', tableRows()[3]!);

    // Assert
    expect(during).toEqual([1, 1]);
    expect(lit).toBe(true);
    expect(host.querySelectorAll('[data-active]')).toHaveLength(0);
  });

  it('draws the figures unlinked outside a provider: no tab stops', () => {
    // Arrange & Act
    act(() =>
      root.render(
        createElement(LinkedTable, { label: 'Metrics', columns: COLUMNS, rows: ROWS }),
      ),
    );

    // Assert
    expect(host.querySelectorAll('[tabindex]')).toHaveLength(0);
  });
});
