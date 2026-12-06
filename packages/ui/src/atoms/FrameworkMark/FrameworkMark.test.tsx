import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { FrameworkMark } from './FrameworkMark';

afterEach(cleanup);

describe('FrameworkMark', () => {
  it('draws one path on a 24-unit box', () => {
    // Arrange
    const { container } = render(<FrameworkMark framework="next" />);

    // Act
    const svg = container.firstElementChild;

    // Assert
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg?.querySelectorAll('path')).toHaveLength(1);
  });

  it('draws a different mark for each framework', () => {
    // Arrange
    const paths = (['next', 'expo', 'react'] as const).map((framework) => {
      const { container } = render(<FrameworkMark framework={framework} />);
      return container.querySelector('path')?.getAttribute('d');
    });

    // Act
    const distinct = new Set(paths);

    // Assert
    expect(distinct.size).toBe(3);
  });

  it('hides the mark from the accessibility tree', () => {
    // Arrange
    const { container } = render(<FrameworkMark framework="expo" />);

    // Act
    const svg = container.firstElementChild;

    // Assert
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
  });

  it('appends a caller-supplied className after the base class', () => {
    // Arrange
    const { container } = render(<FrameworkMark framework="react" className="x" />);

    // Act
    const className = container.firstElementChild?.getAttribute('class');

    // Assert
    expect(className).toBe('ds-framework-mark x');
  });
});
