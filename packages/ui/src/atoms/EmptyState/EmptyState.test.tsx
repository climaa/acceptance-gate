import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { EmptyState } from './EmptyState';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

describe('EmptyState', () => {
  it('renders the message', () => {
    // Arrange & Act
    render(<EmptyState message="No posts for this tag" />);

    // Assert
    expect(screen.getByText('No posts for this tag')).toBeTruthy();
  });

  it('renders the icon slot when given', () => {
    // Arrange & Act
    render(<EmptyState message="No posts" icon={<svg data-testid="icon" />} />);

    // Assert
    expect(screen.getByTestId('icon')).toBeTruthy();
  });

  it('renders the action slot when given', () => {
    // Arrange & Act
    render(<EmptyState message="No posts" action={<button>Clear filter</button>} />);

    // Assert
    expect(screen.getByRole('button', { name: 'Clear filter' })).toBeTruthy();
  });

  it('renders no icon or action wrapper elements when neither is given', () => {
    // Arrange & Act
    const { container } = render(<EmptyState message="No posts" />);

    // Assert
    expect(container.querySelector('.ds-empty__icon')).toBeNull();
    expect(container.querySelector('.ds-empty__action')).toBeNull();
  });

  it('carries only the block class when no className is supplied', () => {
    // Arrange & Act
    const { container } = render(<EmptyState message="No posts" />);

    // Assert
    // Exact, not `toContain`: an omitted `className` must be filtered out rather
    // than joined in as a trailing empty or `undefined` class.
    expect(container.firstElementChild?.className).toBe('ds-empty');
  });

  it('appends a caller-supplied className', () => {
    // Arrange & Act
    const { container } = render(<EmptyState message="No posts" className="u-mt-4" />);

    // Assert
    expect(container.firstElementChild?.className).toBe('ds-empty u-mt-4');
  });

  it('sets a title above the message when given', () => {
    // Arrange
    const { container } = render(
      <EmptyState title="No posts yet." message="Write one and publish it." />,
    );

    // Act
    const title = container.querySelector('.ds-empty__title');

    // Assert
    expect(title?.textContent).toBe('No posts yet.');
    expect(title?.nextElementSibling?.textContent).toBe('Write one and publish it.');
  });

  it('renders no title element when none is given', () => {
    // Arrange & Act
    const { container } = render(<EmptyState message="No posts" />);

    // Assert
    expect(container.querySelector('.ds-empty__title')).toBeNull();
  });
});
