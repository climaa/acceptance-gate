import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Transcript } from './Transcript';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

const STEPS = [
  { title: 'Open the console', lede: 'It opens on the sets.' },
  { title: 'Ask for a comparison', lede: 'Pick a before and an after.' },
  { title: 'Read the verdict', lede: 'A finished comparison opens on its counts.' },
];

describe('Transcript', () => {
  it('renders the steps as an ordered list, one item per step', () => {
    // Arrange
    render(<Transcript steps={STEPS} />);

    // Act
    const list = screen.getByRole('list');

    // Assert
    expect(list.tagName).toBe('OL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  });

  it("gives each item its step's title, then its lede", () => {
    // Arrange
    render(<Transcript steps={STEPS} />);

    // Act
    const item = screen.getAllByRole('listitem')[1];
    const title = within(item!).getByText('Ask for a comparison');
    const lede = within(item!).getByText('Pick a before and an after.');

    // Assert
    expect(title.compareDocumentPosition(lede)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('marks the current step, and only it, with aria-current="step"', () => {
    // Arrange
    render(<Transcript current={3} steps={STEPS} />);

    // Act
    const items = screen.getAllByRole('listitem');

    // Assert
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([
      null,
      null,
      'step',
    ]);
  });

  it('marks no step when there is no current one', () => {
    // Arrange
    render(<Transcript steps={STEPS} />);

    // Act
    const marked = document.querySelectorAll('[aria-current]');

    // Assert
    expect(marked).toHaveLength(0);
  });

  it("hides the drawn number from assistive tech, which hears the list's own", () => {
    // Arrange
    render(<Transcript steps={STEPS} />);

    // Act
    const number = screen.getByText('2.');

    // Assert
    expect(number.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('names the list by its heading, "Transcript" unless the caller passes one', () => {
    // Arrange
    const { rerender } = render(<Transcript steps={STEPS} />);
    const before = screen.getByRole('region', { name: 'Transcript' });

    // Act
    rerender(<Transcript heading="What the tour says" headingLevel="h3" steps={STEPS} />);

    // Assert
    expect(before).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 3, name: 'What the tour says' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'What the tour says' })).toBeTruthy();
  });

  it('appends a caller-supplied className to the transcript', () => {
    // Arrange
    render(<Transcript className="u-mt-2" steps={STEPS} />);

    // Act
    const region = screen.getByRole('region');

    // Assert
    expect(region.className).toBe('ds-transcript u-mt-2');
  });
});
