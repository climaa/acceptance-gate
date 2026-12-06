import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';

import {
  CELL,
  cropToDesignPixels,
  decodePng,
  groundOf,
  inkMap,
  inkMatch,
  inkRecall,
  tileDistance,
} from '../tile.mjs';

const GROUND = [236, 228, 212];
const INK = [17, 17, 17];
const SCRIM = [48, 46, 40];

/** A small in-memory image, every pixel painted by `paint`.
 *  @param {number} width @param {number} height
 *  @param {(x: number, y: number) => number[]} paint */
function image(width, height, paint) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set([...paint(x, y), 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** Ground with ink lines: each `[top, left, right]` a 2px-tall line of ink.
 *  @param {number} width @param {number} height @param {number[][]} lines */
function page(width, height, lines) {
  return image(width, height, (x, y) =>
    lines.some(([top, left, right]) => y >= top && y < top + 2 && x >= left && x < right)
      ? INK
      : GROUND,
  );
}

const sum = ([r, g, b]) => r + g + b;

describe('groundOf', () => {
  it('reads the most common colour, not the corner', () => {
    // Arrange: a scrim band across the top, the sheet's ground below it.
    const sheet = image(40, 40, (_, y) => (y < 8 ? SCRIM : GROUND));

    // Act
    const ground = groundOf(sheet);

    // Assert
    expect(Math.abs(ground - sum(GROUND))).toBeLessThan(30);
  });
});

describe('inkMap', () => {
  it('marks the cells a line of ink crosses and no other', () => {
    // Arrange: one line in the second row of cells, across the first cell only.
    const shot = page(CELL * 3, CELL * 3, [[CELL + 2, 0, 4]]);

    // Act
    const map = inkMap(shot, shot.width, shot.height);

    // Assert
    expect([map.columns, map.rows]).toEqual([3, 3]);
    expect(Array.from(map.cells)).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0]);
  });
});

describe('inkRecall', () => {
  it('counts a cell as matched when the other map has ink one cell away', () => {
    // Arrange: the same line, one cell lower on the other side.
    const from = inkMap(page(32, 32, [[0, 0, 4]]), 32, 32);
    const to = inkMap(page(32, 32, [[CELL, 0, 4]]), 32, 32);

    // Act
    const recall = inkRecall(from, to);

    // Assert
    expect(recall).toBe(1);
  });

  it('is 1 for a map with no ink', () => {
    // Arrange
    const blank = inkMap(page(16, 16, []), 16, 16);
    const inked = inkMap(page(16, 16, [[0, 0, 16]]), 16, 16);

    // Act
    const recall = inkRecall(blank, inked);

    // Assert
    expect(recall).toBe(1);
  });
});

describe('inkMatch', () => {
  it('counts the ink cells and those with ink near them on the other side', () => {
    // Arrange
    const from = inkMap(page(32, 16, [[0, 0, 32]]), 32, 16);
    const to = inkMap(page(32, 16, [[0, 0, 8]]), 32, 16);

    // Act
    const match = inkMatch(from, to);

    // Assert
    expect(match).toEqual({ inked: 4, matched: 2 });
  });
});

describe('tileDistance', () => {
  it('is 0 for a tile that draws the screenshot', () => {
    // Arrange
    const lines = [
      [4, 4, 60],
      [20, 4, 40],
    ];

    // Act
    const result = tileDistance(page(64, 32, lines), page(64, 32, lines));

    // Assert
    expect(result).toEqual({ distance: 0, sizeDelta: null });
  });

  it('stays 0 when the text sits a few pixels off', () => {
    // Arrange: the tile's lines three pixels lower than the screenshot's.
    const tile = page(64, 40, [
      [7, 4, 60],
      [23, 4, 40],
    ]);
    const shot = page(64, 40, [
      [4, 4, 60],
      [20, 4, 40],
    ]);

    // Act
    const { distance } = tileDistance(tile, shot);

    // Assert
    expect(distance).toBe(0);
  });

  it('is near 1 when the two draw text in different places', () => {
    // Arrange: the tile's text down the left, the screenshot's down the right.
    const rows = [4, 20, 36, 52];
    const tile = page(
      96,
      64,
      rows.map((top) => [top, 0, 24]),
    );
    const shot = page(
      96,
      64,
      rows.map((top) => [top, 64, 96]),
    );

    // Act
    const { distance } = tileDistance(tile, shot);

    // Assert
    expect(distance).toBe(1);
  });

  it('reads a few unmatched edge cells as 0, not as a layout apart', () => {
    // Arrange: a 6px strip, the screenshot's two end pixels off its ground and the
    // tile's smoothed away, as the 01-atoms meter's rounded ends are.
    const tile = page(64, 6, []);
    const shot = image(64, 6, (x) => (x === 0 || x === 63 ? INK : GROUND));

    // Act
    const { distance } = tileDistance(tile, shot);

    // Assert
    expect(distance).toBe(0);
  });

  it('still reads a small part drawn on the other side as far', () => {
    // Arrange: a knob two cells wide, left on the tile and right on the screenshot,
    // as the dark theme toggle's tile drew the light one's.
    const knob = (from) => (x, y) =>
      x >= from && x < from + 16 && y >= 8 && y < 24 ? INK : GROUND;
    const tile = image(64, 32, knob(8));
    const shot = image(64, 32, knob(40));

    // Act
    const { distance } = tileDistance(tile, shot);

    // Assert
    expect(distance).toBe(1);
  });

  it('scores the shared box and names the size change', () => {
    // Arrange: the screenshot is taller, its extra rows full of ink.
    const tile = page(32, 16, [[4, 0, 32]]);
    const shot = page(32, 48, [
      [4, 0, 32],
      [30, 0, 32],
    ]);

    // Act
    const result = tileDistance(tile, shot);

    // Assert
    expect(result).toEqual({ distance: 0, sizeDelta: '32×16 → 32×48' });
  });
});

describe('decodePng', () => {
  it('reads PNG bytes into an image', () => {
    // Arrange
    const png = new PNG({ width: 2, height: 1 });
    png.data.fill(255);

    // Act
    const decoded = decodePng(PNG.sync.write(png));

    // Assert
    expect([decoded.width, decoded.height]).toEqual([2, 1]);
  });
});

describe('cropToDesignPixels', () => {
  it('box-averages the tile from the export scale down to 1:1', () => {
    // Arrange: a 4×4 tile at @2, left half black, right half white.
    const board = image(4, 4, (x) => (x < 2 ? [0, 0, 0] : [255, 255, 255]));

    // Act
    const tile = cropToDesignPixels(board, [0, 0, 4, 4], 2);

    // Assert
    expect([tile.width, tile.height]).toEqual([2, 2]);
    expect(Array.from(tile.data.slice(0, 4))).toEqual([0, 0, 0, 255]);
    expect(Array.from(tile.data.slice(4, 8))).toEqual([255, 255, 255, 255]);
  });

  it('skips the blended seam the board draws around the tile', () => {
    // Arrange: a grey tile at @1 whose outermost ring is the neighbour's red.
    const board = image(6, 6, (x, y) =>
      x === 0 || y === 0 || x === 5 || y === 5 ? [255, 0, 0] : [128, 128, 128],
    );

    // Act
    const tile = cropToDesignPixels(board, [0, 0, 6, 6], 1);

    // Assert
    expect(Array.from(tile.data.slice(0, 3))).toEqual([128, 128, 128]);
  });
});
