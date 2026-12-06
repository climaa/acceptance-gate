import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Surface } from './Surface';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup.
afterEach(cleanup);

describe('Surface', () => {
  it('renders its children inside one .ds-surface', () => {
    // Arrange
    const ui = (
      <Surface>
        <p>inside</p>
      </Surface>
    );

    // Act
    const { container } = render(ui);

    // Assert
    expect(container.firstElementChild?.className).toBe('ds-surface');
    expect(screen.getByText('inside').parentElement).toBe(container.firstElementChild);
  });

  it('passes a className and other attributes through', () => {
    // Arrange
    const ui = (
      <Surface className="app-panel" aria-label="Summary">
        x
      </Surface>
    );

    // Act
    render(ui);

    // Assert
    const surface = screen.getByLabelText('Summary');
    expect(surface.className).toBe('ds-surface app-panel');
  });
});
