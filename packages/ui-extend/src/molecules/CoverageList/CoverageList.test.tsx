import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CoverageList,
  dimensionHue,
  formatCoverage,
  formatPointsDelta,
} from './CoverageList';

afterEach(cleanup);

describe('dimensionHue', () => {
  it.each([
    ['code', 'chart'],
    ['visual', 'chart-2'],
    ['acceptance', 'chart-3'],
    ['health', 'chart-4'],
  ] as const)('draws %s in %s', (dimension, hue) => {
    // Arrange & Act & Assert
    expect(dimensionHue(dimension)).toBe(hue);
  });
});

describe('formatCoverage', () => {
  it('reads a share as a whole percent', () => {
    // Arrange & Act & Assert
    expect(formatCoverage(30.6)).toBe('31%');
  });

  it('never reads past the ends of the scale', () => {
    // Arrange & Act & Assert
    expect(formatCoverage(104)).toBe('100%');
    expect(formatCoverage(-2)).toBe('0%');
  });

  it('reads 100% only when nothing is left', () => {
    // Arrange & Act & Assert
    expect(formatCoverage(99.9)).toBe('99%');
    expect(formatCoverage(100)).toBe('100%');
  });
});

describe('formatPointsDelta', () => {
  it('writes a rise in points over its window', () => {
    // Arrange & Act & Assert
    expect(formatPointsDelta(7, '30 d')).toBe('+7 pts · 30 d');
  });

  it('writes a fall with a true minus', () => {
    // Arrange & Act & Assert
    expect(formatPointsDelta(-4, '30 d')).toBe('−4 pts · 30 d');
  });

  it('writes no change as zero points', () => {
    // Arrange & Act & Assert
    expect(formatPointsDelta(0, '30 d')).toBe('0 pts · 30 d');
  });

  it('leaves the window out when there is none', () => {
    // Arrange & Act & Assert
    expect(formatPointsDelta(9)).toBe('+9 pts');
  });
});

const ROWS = [
  { dimension: 'code', name: 'Code', detail: 'lines covered', value: 31, delta: 7 },
  {
    dimension: 'health',
    name: 'Health',
    detail: '10 of 11 scopes',
    value: 91,
    delta: -2,
  },
] as const;

/** The row (`<li>`) whose dimension name reads `name`. */
const rowNamed = (name: string) =>
  screen.getAllByRole('listitem').find((row) => within(row).queryByText(name))!;

describe('CoverageList', () => {
  it('renders the heading and one row per dimension, in the order given', () => {
    // Arrange & Act
    render(
      <CoverageList
        title="Repository coverage"
        description="How much each dimension covers."
        rows={[...ROWS]}
        window="30 d"
      />,
    );

    // Assert
    expect(screen.getByText('Repository coverage')).toBeTruthy();
    expect(screen.getByText('How much each dimension covers.')).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(
      rows.map((row) => within(row).getByText(/^(Code|Health)$/).textContent),
    ).toEqual(['Code', 'Health']);
  });

  it('gives each row its figure, its Meter in the dimension hue and its toned delta', () => {
    // Arrange & Act
    render(<CoverageList title="Coverage" rows={[...ROWS]} window="30 d" />);

    // Assert
    const meter = screen.getByRole('meter', { name: 'Code coverage' });
    expect(meter.getAttribute('aria-valuenow')).toBe('31');
    expect(meter.className).toContain('ds-meter--chart');
    expect(screen.getByText('31%')).toBeTruthy();
    expect(screen.getByText('+7 pts · 30 d').className).toContain('ds-badge--success');
    expect(screen.getByText('−2 pts · 30 d').className).toContain('ds-badge--danger');
  });

  it('draws the key dot in the dimension hue, hidden from assistive tech', () => {
    // Arrange & Act
    const { container } = render(<CoverageList title="Coverage" rows={[...ROWS]} />);

    // Assert
    const key = container.querySelector('.ds-coverage-list__key--chart-4');
    expect(key?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws no delta for a row that has no history yet', () => {
    // Arrange & Act
    const { container } = render(
      <CoverageList
        title="Coverage"
        rows={[{ dimension: 'visual', name: 'Visual', value: 76 }]}
      />,
    );

    // Assert
    expect(container.querySelector('.ds-badge')).toBeNull();
    expect(screen.getByText('76%')).toBeTruthy();
  });

  it('marks only the active dimension’s row', () => {
    // Arrange & Act
    render(<CoverageList title="Coverage" rows={[...ROWS]} active="health" />);

    // Assert
    expect(rowNamed('Health').hasAttribute('data-active')).toBe(true);
    expect(rowNamed('Code').hasAttribute('data-active')).toBe(false);
  });

  it('reports a row’s dimension on pointer and focus, and null when it leaves', () => {
    // Arrange
    const onActiveChange = vi.fn();
    render(
      <CoverageList title="Coverage" rows={[...ROWS]} onActiveChange={onActiveChange} />,
    );
    const code = rowNamed('Code');

    // Act
    fireEvent.pointerEnter(code);
    fireEvent.pointerLeave(code);
    fireEvent.focus(rowNamed('Health'));
    fireEvent.blur(rowNamed('Health'));

    // Assert
    expect(onActiveChange.mock.calls).toEqual([['code'], [null], ['health'], [null]]);
  });

  it('gives each row a tab stop only when something listens', () => {
    // Arrange
    const { rerender } = render(<CoverageList title="Coverage" rows={[...ROWS]} />);
    const unlinked = rowNamed('Code').getAttribute('tabindex');

    // Act
    rerender(
      <CoverageList title="Coverage" rows={[...ROWS]} onActiveChange={() => {}} />,
    );

    // Assert
    expect(unlinked).toBeNull();
    expect(rowNamed('Code').getAttribute('tabindex')).toBe('0');
  });
});
