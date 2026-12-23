import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BucketChip, type BucketChipTone } from './BucketChip';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

// Typed as the union rather than inferred, so removing a tone from BucketChipTone
// fails the typecheck here. Adding one is not caught — the new tone simply has no
// row until someone writes it.
const TONES: BucketChipTone[] = ['danger', 'accent', 'neutral', 'muted', 'a11y'];

const OTHER_TONES = TONES.filter((tone) => tone !== 'a11y');

describe('BucketChip', () => {
  it('names the button by its visible text, the label then the count', () => {
    // Arrange & Act
    // WCAG 2.5.3: the visible text must be part of the accessible name, so the
    // count is in the name rather than hidden behind an `aria-label`.
    render(<BucketChip tone="danger" label="changed" count={17} />);

    // Assert
    expect(screen.getByRole('button', { name: 'changed 17' })).toBeDefined();
  });

  it('distinguishes `changed` from `unchanged` by the start of the name', () => {
    // Arrange & Act
    render(
      <>
        <BucketChip tone="danger" label="changed" count={17} />
        <BucketChip tone="muted" label="unchanged" count={89} />
      </>,
    );

    // Assert
    // `getByRole` throws on more than one match, so each of these asserts that
    // the substring relationship between the two labels does not leak.
    expect(screen.getByRole('button', { name: /^changed / }).textContent).toBe(
      'changed 17',
    );
    expect(screen.getByRole('button', { name: /^unchanged / }).textContent).toBe(
      'unchanged 89',
    );
  });

  it('renders the count in the element carrying the tabular-numerals treatment', () => {
    // Arrange
    const { container } = render(<BucketChip tone="neutral" label="total" count={106} />);

    // Act
    const count = container.querySelector('.ds-bucket-chip__count');

    // Assert
    expect(count?.textContent).toBe('106');
  });

  it('carries no aria-label or aria-describedby, so the name is the visible text', () => {
    // Arrange
    render(<BucketChip tone="neutral" label="total" count={106} />);

    // Act
    const button = screen.getByRole('button', { name: 'total 106' });

    // Assert
    expect(button.hasAttribute('aria-label')).toBe(false);
    expect(button.hasAttribute('aria-describedby')).toBe(false);
  });

  it.each(TONES)('maps the %s tone to its modifier class', (tone) => {
    // Arrange
    render(<BucketChip tone={tone} label="changed" count={1} />);

    // Act
    const chip = screen.getByRole('button', { name: /^changed / });

    // Assert
    // Exact, not `toContain`: an omitted `className` must be filtered out rather
    // than joined in as a trailing empty or `undefined` class.
    expect(chip.className).toBe(`ds-bucket-chip ds-bucket-chip--${tone}`);
  });

  // The exclusivity the tone exists for: an accessibility failure must not be
  // able to borrow the look of a pixel bucket, or vice versa.
  it.each(OTHER_TONES)('does not emit the a11y modifier class for %s', (tone) => {
    // Arrange & Act
    const { container } = render(<BucketChip tone={tone} label="changed" count={1} />);

    // Assert
    expect(container.querySelector('.ds-bucket-chip--a11y')).toBeNull();
  });

  it('reflects `pressed` into aria-pressed', () => {
    // Arrange & Act
    render(<BucketChip tone="danger" label="changed" count={1} pressed />);

    // Assert
    expect(
      screen.getByRole('button', { name: /^changed / }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('emits aria-pressed="false" when explicitly unpressed', () => {
    // Arrange & Act
    render(<BucketChip tone="danger" label="changed" count={1} pressed={false} />);

    // Assert
    expect(
      screen.getByRole('button', { name: /^changed / }).getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('emits no aria-pressed attribute when `pressed` is absent', () => {
    // Arrange & Act
    // A chip that is only a summary is not a toggle; `aria-pressed="false"` would
    // announce a filter that does not exist.
    render(<BucketChip tone="danger" label="changed" count={1} />);

    // Assert
    expect(
      screen.getByRole('button', { name: /^changed / }).hasAttribute('aria-pressed'),
    ).toBe(false);
  });

  it('is a type="button", so a chip inside a form submits nothing', () => {
    // Arrange & Act
    render(<BucketChip tone="danger" label="changed" count={1} />);

    // Assert
    expect(screen.getByRole('button', { name: /^changed / }).getAttribute('type')).toBe(
      'button',
    );
  });

  it('calls onClick when activated', () => {
    // Arrange
    const onClick = vi.fn();
    render(<BucketChip tone="danger" label="changed" count={1} onClick={onClick} />);

    // Act
    fireEvent.click(screen.getByRole('button', { name: /^changed / }));

    // Assert
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('appends a caller-supplied className after the tone class', () => {
    // Arrange & Act
    render(<BucketChip tone="danger" label="changed" count={1} className="u-mt-2" />);

    // Assert
    expect(screen.getByRole('button', { name: /^changed / }).className).toBe(
      'ds-bucket-chip ds-bucket-chip--danger u-mt-2',
    );
  });
});
