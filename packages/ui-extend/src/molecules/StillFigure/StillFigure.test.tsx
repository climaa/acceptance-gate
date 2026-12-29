import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { StillFigure } from './StillFigure';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

const STILL = {
  light: '/still-light.jpg',
  dark: '/still-dark.jpg',
  width: 1280,
  height: 820,
  alt: 'The console with three screenshot sets',
};

const CALLOUTS = [
  { x: 640, y: 205, width: 100, height: 41 },
  { x: 128, y: 410, width: 256, height: 82 },
];

const calloutAt = (number: number) =>
  screen.getByText(String(number)).parentElement as HTMLElement;

describe('StillFigure', () => {
  it('shows the still once per theme, both described by its alt', () => {
    // Arrange
    render(<StillFigure callouts={CALLOUTS} still={STILL} />);

    // Act
    const images = screen.getAllByRole('img', { name: STILL.alt });

    // Assert
    expect(images.map((image) => image.getAttribute('src'))).toEqual([
      STILL.light,
      STILL.dark,
    ]);
    expect(images.map((image) => image.className)).toEqual([
      'ds-still-figure__image ds-still-figure__image--light',
      'ds-still-figure__image ds-still-figure__image--dark',
    ]);
  });

  it('numbers the callouts in order, from 1, as text', () => {
    // Arrange
    render(<StillFigure callouts={CALLOUTS} still={STILL} />);

    // Act
    const numbers = [...document.querySelectorAll('.ds-callout-marker')].map(
      (marker) => marker.textContent,
    );

    // Assert
    expect(numbers).toEqual(['1', '2']);
  });

  it('sets each marker on its box corner, in shares of the still', () => {
    // Arrange
    render(<StillFigure callouts={CALLOUTS} still={STILL} />);

    // Act
    const second = calloutAt(2);

    // Assert
    expect(second.style.getPropertyValue('--ds-callout-x')).toBe('10%');
    expect(second.style.getPropertyValue('--ds-callout-y')).toBe('50%');
    expect(second.style.left).toBe('');
    expect(second.style.top).toBe('');
  });

  it('passes a corner flush with the left and top edges as 0%, for the stylesheet to hold inside', () => {
    // Arrange
    const flush = [{ x: 0, y: 0, width: 1280, height: 48 }];

    // Act
    render(<StillFigure callouts={flush} still={STILL} />);
    const marker = calloutAt(1);

    // Assert
    expect(marker.style.getPropertyValue('--ds-callout-x')).toBe('0%');
    expect(marker.style.getPropertyValue('--ds-callout-y')).toBe('0%');
  });

  it('outlines nothing and marks no callout current at rest', () => {
    // Arrange
    render(<StillFigure callouts={CALLOUTS} still={STILL} />);

    // Act
    const outline = document.querySelector('.ds-still-figure__outline');
    const current = document.querySelector('[aria-current]');

    // Assert
    expect(outline).toBeNull();
    expect(current).toBeNull();
  });

  it('rings the current callout and outlines its box, and nothing else', () => {
    // Arrange
    render(<StillFigure callouts={CALLOUTS} current={2} still={STILL} />);

    // Act
    const outline = document.querySelector<HTMLElement>('.ds-still-figure__outline');
    const current = document.querySelectorAll('[aria-current="step"]');

    // Assert
    expect([...current].map((marker) => marker.textContent)).toEqual(['2']);
    expect(outline?.style.left).toBe('10%');
    expect(outline?.style.top).toBe('50%');
    expect(outline?.style.width).toBe('20%');
    expect(outline?.style.height).toBe('10%');
  });

  it('outlines nothing when the current number names no callout', () => {
    // Arrange
    render(<StillFigure callouts={CALLOUTS} current={3} still={STILL} />);

    // Act
    const outline = document.querySelector('.ds-still-figure__outline');

    // Assert
    expect(outline).toBeNull();
  });

  it('keeps the still in its own proportions when it is not cropped', () => {
    // Arrange
    const { container } = render(<StillFigure callouts={CALLOUTS} still={STILL} />);

    // Act
    const figure = container.querySelector<HTMLElement>('figure');
    const layer = container.querySelector<HTMLElement>('.ds-still-figure__still');

    // Assert
    expect(figure?.className).toBe('ds-still-figure');
    expect(layer?.style.aspectRatio).toBe('1280 / 820');
  });

  it('cuts the still round its callouts for a window', () => {
    // Arrange
    const frame = { width: 600, height: 260 };

    // Act
    const { container } = render(
      <StillFigure callouts={CALLOUTS} crop={frame} still={STILL} />,
    );

    // Assert
    // The markers (640, 205) and (128, 410) and the middles (690, 225.5) and
    // (256, 451) span (128, 205)–(690, 451): 0.8 is the scale, and the 750 × 325
    // window is centred on (409, 328), so its corner is (34, 165.5).
    const figure = container.querySelector<HTMLElement>('figure');
    const layer = container.querySelector<HTMLElement>('.ds-still-figure__still');
    expect(figure?.className).toBe('ds-still-figure ds-still-figure--cropped');
    expect(figure?.style.width).toBe('600px');
    expect(figure?.style.height).toBe('260px');
    expect(layer?.style.width).toBe('1024px');
    expect(layer?.style.height).toBe('656px');
    expect(layer?.style.left).toBe('-27.2px');
    expect(layer?.style.top).toBe('-132.4px');
  });

  it('cuts the still round the current callout alone when asked to', () => {
    // Arrange
    const frame = { width: 600, height: 260 };

    // Act
    const { container } = render(
      <StillFigure
        callouts={CALLOUTS}
        crop={frame}
        cropAround="current"
        current={2}
        still={STILL}
      />,
    );

    // Assert
    // Callout 2's box (128, 410)–(384, 492): 0.8 is the scale, and the 750 × 325
    // window centred on (256, 451) is clamped to the left edge, so its corner is
    // (0, 288.5). Callout 1 stays numbered 1 though it falls outside.
    const layer = container.querySelector<HTMLElement>('.ds-still-figure__still');
    expect(layer?.style.left).toBe('0px');
    expect(layer?.style.top).toBe(`${-288.5 * 0.8}px`);
    expect(screen.getByText('1')).toBeTruthy();
  });

  it('appends a caller-supplied className', () => {
    // Arrange
    const { container } = render(
      <StillFigure callouts={CALLOUTS} className="u-mt-2" still={STILL} />,
    );

    // Act
    const figure = container.querySelector('figure');

    // Assert
    expect(figure?.className).toBe('ds-still-figure u-mt-2');
  });
});
