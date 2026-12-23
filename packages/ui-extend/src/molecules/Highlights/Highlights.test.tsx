import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Highlights } from './Highlights';

afterEach(cleanup);

const HIGHLIGHTS = [
  { tone: 'alert', text: 'Visual is the widest gap.' },
  { tone: 'code', text: 'Most red coverage is unmeasured.' },
] as const;

describe('Highlights', () => {
  it('leads an alert with its badge and a dimension with its key colour', () => {
    // Arrange / Act
    const { container } = render(
      <Highlights title="Summary" highlights={[...HIGHLIGHTS]} />,
    );

    // Assert
    expect(screen.getByText('alert')).toBeTruthy();
    expect(container.querySelector('.ds-highlights__key--chart')).toBeTruthy();
  });

  it('titles itself at the level the page asks for', () => {
    // Arrange / Act
    render(<Highlights title="Summary" highlights={[...HIGHLIGHTS]} headingLevel="h3" />);

    // Assert
    expect(screen.getByRole('heading', { level: 3, name: 'Summary' })).toBeTruthy();
  });

  it('draws no chevron without a toggle', () => {
    // Arrange / Act
    render(<Highlights title="Summary" highlights={[...HIGHLIGHTS]} />);

    // Assert
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says it is collapsed and points the chevron at its list', () => {
    // Arrange / Act
    const { container } = render(
      <Highlights
        title="Summary"
        highlights={[...HIGHLIGHTS]}
        collapsed
        onToggle={() => {}}
      />,
    );

    // Assert
    const button = screen.getByRole('button', { name: 'Expand Summary' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.ds-highlights--collapsed')).toBeTruthy();
    expect(button.getAttribute('aria-controls')).toBe(container.querySelector('ul')!.id);
  });

  it('asks for the other state when the chevron is pressed', () => {
    // Arrange
    const onToggle = vi.fn();
    render(
      <Highlights title="Summary" highlights={[...HIGHLIGHTS]} onToggle={onToggle} />,
    );

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Summary' }));

    // Assert
    expect(onToggle).toHaveBeenCalledOnce();
  });
});
