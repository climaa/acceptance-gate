import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CalloutMarker } from './CalloutMarker';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

describe('CalloutMarker', () => {
  it('draws its number as text in the DOM, not as an image', () => {
    // Arrange
    render(<CalloutMarker number={2} />);

    // Act
    const marker = screen.getByText('2');

    // Assert
    expect(marker.tagName).toBe('SPAN');
    expect(marker.textContent).toBe('2');
  });

  it('carries only the base class at rest', () => {
    // Arrange
    render(<CalloutMarker number={2} />);

    // Act
    const marker = screen.getByText('2');

    // Assert
    // Exact, not `toContain`: an omitted modifier and `className` must be
    // filtered out rather than joined in as `false` or `undefined`.
    expect(marker.className).toBe('ds-callout-marker');
  });

  it('claims no current state at rest', () => {
    // Arrange
    render(<CalloutMarker number={2} />);

    // Act
    const marker = screen.getByText('2');

    // Assert
    expect(marker.hasAttribute('aria-current')).toBe(false);
  });

  it('adds the current modifier class when current', () => {
    // Arrange
    render(<CalloutMarker current number={2} />);

    // Act
    const marker = screen.getByText('2');

    // Assert
    expect(marker.className).toBe('ds-callout-marker ds-callout-marker--current');
  });

  it('tells assistive tech it is the current step, not by its ring alone', () => {
    // Arrange
    render(<CalloutMarker current number={2} />);

    // Act
    const marker = screen.getByText('2');

    // Assert
    expect(marker.getAttribute('aria-current')).toBe('step');
  });

  it('appends a caller-supplied className after the modifier', () => {
    // Arrange
    render(<CalloutMarker className="u-mt-2" current number={2} />);

    // Act
    const marker = screen.getByText('2');

    // Assert
    expect(marker.className).toBe('ds-callout-marker ds-callout-marker--current u-mt-2');
  });
});
