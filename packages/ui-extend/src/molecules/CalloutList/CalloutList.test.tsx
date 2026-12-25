import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CalloutList } from './CalloutList';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

const CALLOUTS = [
  'One row per screenshot set',
  'The commit and branch behind each set',
  'How many stories it holds',
];

describe('CalloutList', () => {
  it('is an ordered list, one item per callout, in the given order', () => {
    // Arrange
    render(<CalloutList callouts={CALLOUTS} />);

    // Act
    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');

    // Assert
    expect(list.tagName).toBe('OL');
    expect(items.map((item) => item.textContent)).toEqual([
      '1One row per screenshot set',
      '2The commit and branch behind each set',
      '3How many stories it holds',
    ]);
  });

  it("numbers each item with a CalloutMarker whose number is the item's index + 1", () => {
    // Arrange
    render(<CalloutList callouts={CALLOUTS} />);

    // Act
    const markers = screen
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.ds-callout-marker'));

    // Assert
    expect(markers.map((marker) => marker?.textContent)).toEqual(['1', '2', '3']);
  });

  it('marks no item at rest', () => {
    // Arrange
    render(<CalloutList callouts={CALLOUTS} />);

    // Act
    const items = screen.getAllByRole('listitem');

    // Assert
    expect(items.map((item) => item.hasAttribute('aria-current'))).toEqual([
      false,
      false,
      false,
    ]);
    expect(document.querySelectorAll('.ds-callout-marker--current')).toHaveLength(0);
  });

  it('marks the current item and rings its marker, and no other', () => {
    // Arrange
    render(<CalloutList callouts={CALLOUTS} current={2} />);

    // Act
    const items = screen.getAllByRole('listitem');

    // Assert
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([
      null,
      'step',
      null,
    ]);
    const ringed = document.querySelectorAll('.ds-callout-marker--current');
    expect(ringed).toHaveLength(1);
    expect(ringed[0]?.textContent).toBe('2');
  });

  it('appends a caller-supplied className to the list', () => {
    // Arrange
    render(<CalloutList callouts={CALLOUTS} className="u-mt-2" />);

    // Act
    const list = screen.getByRole('list');

    // Assert
    expect(list.className).toBe('ds-callout-list u-mt-2');
  });
});
