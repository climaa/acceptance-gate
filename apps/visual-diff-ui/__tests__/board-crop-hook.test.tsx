// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanZoomRect } from '@gate/ui';
import { useBoardCrop, useBoardTiles } from '../hooks/useBoardCrop';
import { asBoard } from '../lib/served-config';

/**
 * The cut behind a pinned crop: the board's export scale, read off its sidecar,
 * and the region redrawn at CSS size into a canvas.
 *
 * jsdom has no image decoding and no canvas, so both are stood in for at the
 * browser's own seams — `Image`, `getContext`, `toBlob`, `createObjectURL` —
 * and what is asserted is what the hook asks of them and hands back.
 */

const drawImage = vi.fn();
const revoked: string[] = [];

/** An Image that "loads" as soon as it is given a source, or fails to. */
function imageThat(loads: boolean) {
  return class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 2000;
    naturalHeight = 1000;
    set src(_value: string) {
      queueMicrotask(() => (loads ? this.onload?.() : this.onerror?.()));
    }
  };
}

function Probe({ rect, frame }: { rect: PanZoomRect | null; frame?: number }) {
  const crop = useBoardCrop(asBoard('01-atoms-1'), rect, frame);

  return <p>{crop ? `${crop.url} ${crop.width}×${crop.height}` : 'no crop'}</p>;
}

/** Whether the crop is still being made, has none, or is in hand. */
function StateProbe({ rect }: { rect: PanZoomRect | null }) {
  const crop = useBoardCrop(asBoard('01-atoms-1'), rect);
  const state = crop === undefined ? 'making' : crop === null ? 'none' : 'cut';

  return <p>{state}</p>;
}

const RECT = { x: 10, y: 20, width: 200, height: 100 };

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ scale: 2 }), { status: 200 })),
  );
  vi.stubGlobal('Image', imageThat(true));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ({ drawImage }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
    callback(new Blob(['png']));
  });
  URL.createObjectURL = vi.fn(() => 'blob:crop');
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url);
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  drawImage.mockReset();
  revoked.length = 0;
});

describe('useBoardCrop', () => {
  it('is nothing without a crop to cut', async () => {
    // Act
    render(<Probe rect={null} />);
    await settle();

    // Assert
    expect(screen.getByText('no crop')).toBeTruthy();
  });

  // A board exported at 2× is two PNG pixels per CSS pixel.
  it('cuts the region at CSS size, at its board’s export scale', async () => {
    // Act
    render(<Probe rect={RECT} />);
    await settle();

    // Assert
    expect({
      shown: screen.getByText('blob:crop 100×50') !== null,
      drawn: drawImage.mock.calls[0]?.slice(1),
    }).toEqual({ shown: true, drawn: [10, 20, 200, 100, 0, 0, 100, 50] });
  });

  it('lets the cut go when the crop changes', async () => {
    // Arrange
    const { rerender } = render(<Probe rect={RECT} />);
    await settle();

    // Act
    rerender(<Probe rect={{ ...RECT, x: 11 }} />);
    await settle();

    // Assert
    expect(revoked).toEqual(['blob:crop']);
  });

  it('is nothing for a board whose image will not decode', async () => {
    // Arrange
    vi.stubGlobal('Image', imageThat(false));
    // Act
    render(<Probe rect={RECT} />);
    await settle();

    // Assert
    expect(screen.getByText('no crop')).toBeTruthy();
  });

  it('is nothing for a board with no sidecar to say its scale', async () => {
    // Arrange
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 404 })),
    );
    // Act
    render(<Probe rect={RECT} />);
    await settle();

    // Assert
    expect(screen.getByText('no crop')).toBeTruthy();
  });

  it('is nothing where the browser will not draw', async () => {
    // Arrange
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    // Act
    render(<Probe rect={RECT} />);
    await settle();

    // Assert
    expect(screen.getByText('no crop')).toBeTruthy();
  });

  // The shot view holds the crop's place while it is being made, so a cut that
  // cannot be made has to say so rather than leave that place held for good.
  it('is being made until its cut is in hand, and settles to none when it cannot be', async () => {
    // Arrange
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    render(<StateProbe rect={RECT} />);
    const first = screen.getByRole('paragraph').textContent;

    // Act
    await settle();

    // Assert
    expect([first, screen.getByRole('paragraph').textContent]).toEqual([
      'making',
      'none',
    ]);
  });

  // An address can carry any numbers: a box past the board is held to it.
  it('holds a crop to the board it is a crop of', async () => {
    // Act
    render(<Probe rect={{ x: 1900, y: 900, width: 400, height: 400 }} />);
    await settle();

    // Assert
    expect(drawImage.mock.calls[0]?.slice(1)).toEqual([
      1900, 900, 100, 100, 0, 0, 50, 50,
    ]);
  });

  it('cuts nothing for a crop wholly off the board', async () => {
    // Act
    render(<Probe rect={{ x: 5000, y: 0, width: 10, height: 10 }} />);
    await settle();

    // Assert
    expect({
      drawn: drawImage.mock.calls.length,
      shown: screen.getByText('no crop') !== null,
    }).toEqual({
      drawn: 0,
      shown: true,
    });
  });

  it('cuts nothing larger than a region, however large the board', async () => {
    // Arrange
    vi.stubGlobal(
      'Image',
      class extends imageThat(true) {
        naturalWidth = 100_000;
        naturalHeight = 100_000;
      },
    );
    // Act
    render(<Probe rect={{ x: 0, y: 0, width: 90_000, height: 10 }} />);
    await settle();

    // Assert
    expect(drawImage).not.toHaveBeenCalled();
  });

  // A screen's tile is a page: the console's mobile dashboard is 390×4141, taller
  // than the old 4096 side limit, which dropped the crop for the whole board.
  it('cuts a page-tall tile', async () => {
    // Arrange
    vi.stubGlobal(
      'Image',
      class extends imageThat(true) {
        naturalWidth = 1000;
        naturalHeight = 10_000;
      },
    );
    // Act
    render(<Probe rect={{ x: 0, y: 0, width: 780, height: 8282 }} />);
    await settle();

    // Assert
    expect(screen.getByText('blob:crop 390×4141')).toBeTruthy();
  });

  // The frame is what lets two synced panes share a scale: the crop is drawn at
  // its own CSS size, at the top-left of an image as wide as the screenshot.
  it('frames the cut to the screenshot it is read beside', async () => {
    // Act
    render(<Probe rect={RECT} frame={1248} />);
    await settle();

    // Assert
    expect({
      shown: screen.getByText('blob:crop 1248×50') !== null,
      drawn: drawImage.mock.calls[0]?.slice(1),
    }).toEqual({ shown: true, drawn: [10, 20, 200, 100, 0, 0, 100, 50] });
  });
});

describe('useBoardTiles', () => {
  function Tiles() {
    const tiles = useBoardTiles(asBoard('01-atoms-1'));

    return <p>{tiles ? JSON.stringify(tiles) : 'no tiles'}</p>;
  }

  it('hands back the tiles a tier board’s map answers with', async () => {
    // Arrange
    const tiles = { 'atoms__desktop__light__atoms-badge--accent': [10, 20, 200, 100] };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ tiles }), { status: 200 })),
    );

    // Act
    render(<Tiles />);
    await settle();

    // Assert
    expect(screen.getByText(JSON.stringify(tiles))).toBeTruthy();
  });

  it('is nothing for a map whose tile has no size', async () => {
    // Arrange
    const tiles = { 'atoms__desktop__light__atoms-badge--accent': [10, 20, 0, 100] };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ tiles }), { status: 200 })),
    );

    // Act
    render(<Tiles />);
    await settle();

    // Assert
    expect(screen.getByText('no tiles')).toBeTruthy();
  });
});
