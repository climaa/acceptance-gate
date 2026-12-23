import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Caption } from './Caption';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

const LABEL = 'Six things moved in this run';
const LEDE = 'A finished comparison opens on its counts — one per bucket.';

describe('Caption', () => {
  it("renders the current callout's label, then the step's lede", () => {
    // Arrange
    render(<Caption label={LABEL} lede={LEDE} number={2} />);

    // Act
    const label = screen.getByText(LABEL);
    const lede = screen.getByText(LEDE);

    // Assert
    expect(label.compareDocumentPosition(lede)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('leads the label with the current callout marker, hidden from assistive tech', () => {
    // Arrange
    render(<Caption label={LABEL} lede={LEDE} number={2} />);

    // Act
    const marker = document.querySelector('.ds-callout-marker');

    // Assert
    expect(marker?.textContent).toBe('2');
    expect(marker?.classList.contains('ds-callout-marker--current')).toBe(true);
    expect(marker?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('is a polite, atomic live region, so a change of step is announced whole', () => {
    // Arrange
    render(<Caption label={LABEL} lede={LEDE} number={2} />);

    // Act
    const region = screen.getByText(LABEL).closest('[aria-live]');

    // Assert
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.getAttribute('aria-atomic')).toBe('true');
    expect(region?.contains(screen.getByText(LEDE))).toBe(true);
  });

  it('keeps the same live region when the step changes, so the change is heard', () => {
    // Arrange
    const { rerender } = render(<Caption label={LABEL} lede={LEDE} number={2} />);
    const before = screen.getByText(LABEL).closest('[aria-live]');

    // Act
    rerender(
      <Caption label="The buckets" lede="Each count opens its bucket." number={3} />,
    );

    // Assert
    const after = screen.getByText('The buckets').closest('[aria-live]');
    expect(after).toBe(before);
    expect(after?.textContent).toContain('Each count opens its bucket.');
  });

  it('appends a caller-supplied className to the caption', () => {
    // Arrange
    render(<Caption className="u-mt-2" label={LABEL} lede={LEDE} number={2} />);

    // Act
    const region = screen.getByText(LABEL).closest('[aria-live]');

    // Assert
    expect(region?.className).toBe('ds-caption u-mt-2');
  });
});
