// @vitest-environment jsdom
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemePicker } from '../components/ThemePicker';

/**
 * Inventory C3: the review themes a capture may shoot beside the policy's own,
 * offered only when the served policy declares some (trucutru alone does).
 */

const THEMES = ['jungle', 'beach', 'cave', 'space'];

afterEach(cleanup);

describe('ThemePicker', () => {
  it('draws nothing for a policy with no review themes', () => {
    // Arrange & Act
    const { container } = render(
      <ThemePicker value={[]} onChange={vi.fn()} disabled={false} themes={[]} />,
    );

    // Assert
    expect(container.innerHTML).toBe('');
  });

  it('offers one box per review theme, and says nothing ticked is the gate’s own', () => {
    // Arrange & Act
    render(
      <ThemePicker value={[]} onChange={vi.fn()} disabled={false} themes={THEMES} />,
    );

    // Assert
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    expect(screen.getByRole('note', { name: 'theme scope' }).textContent).toMatch(
      /^nothing ticked — light and dark only/,
    );
  });

  // The same choice always sends the same request, whatever order it was ticked in.
  it('keeps the policy’s order whatever order the boxes are ticked in', () => {
    // Arrange
    const onChange = vi.fn();
    render(
      <ThemePicker
        value={['space']}
        onChange={onChange}
        disabled={false}
        themes={THEMES}
      />,
    );

    // Act
    fireEvent.click(screen.getByRole('checkbox', { name: 'jungle' }));

    // Assert
    expect(onChange).toHaveBeenCalledWith(['jungle', 'space']);
  });
});
