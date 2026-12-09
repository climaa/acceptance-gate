import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { OutGlyph } from './OutGlyph';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

describe('OutGlyph', () => {
  it("draws on lucide's 24-unit grid, so IconButton's CSS can size it", () => {
    // Arrange & Act
    const { container } = render(<OutGlyph />);

    // Assert
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg?.hasAttribute('width')).toBe(false);
    expect(svg?.hasAttribute('height')).toBe(false);
  });

  // A filled or fixed-colour glyph would not follow the button's text colour
  // across themes; the stroke takes `currentColor` and the shapes stay hollow.
  it('strokes in the colour of the text around it and fills nothing', () => {
    // Arrange & Act
    const { container } = render(<OutGlyph />);

    // Assert
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('stroke')).toBe('currentColor');
    expect(svg?.getAttribute('fill')).toBe('none');
    expect(svg?.getAttribute('stroke-width')).toBe('2');
    expect(svg?.getAttribute('stroke-linecap')).toBe('round');
    expect(svg?.getAttribute('stroke-linejoin')).toBe('round');
  });

  it("draws square-arrow-out-up-right's box, shaft and arrowhead", () => {
    // Arrange & Act
    const { container } = render(<OutGlyph />);

    // Assert
    const paths = [...container.querySelectorAll('svg > path')].map((path) =>
      path.getAttribute('d'),
    );
    expect(paths).toEqual([
      'M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6',
      'm21 3-9 9',
      'M15 3h6v6',
    ]);
  });

  // IconButton names the link by its label; a glyph carrying text or a title
  // of its own would hand assistive tech a second, competing name.
  it('carries no text or title of its own', () => {
    // Arrange & Act
    const { container } = render(<OutGlyph />);

    // Assert
    expect(container.textContent).toBe('');
    expect(container.querySelector('title')).toBeNull();
  });
});
