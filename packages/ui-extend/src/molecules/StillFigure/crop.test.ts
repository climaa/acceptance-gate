import { describe, expect, it } from 'vitest';

import { stillCrop, unionBox } from './crop';

const IMAGE = { width: 1280, height: 820 };
const PHONE = { width: 390, height: 260 };

describe('unionBox', () => {
  it('spans every box it is given', () => {
    // Arrange
    const boxes = [
      { x: 100, y: 200, width: 50, height: 20 },
      { x: 300, y: 150, width: 40, height: 100 },
    ];

    // Act
    const union = unionBox(boxes);

    // Assert
    expect(union).toEqual({ x: 100, y: 150, width: 240, height: 100 });
  });

  it('is undefined when there is no box', () => {
    // Arrange
    const boxes: never[] = [];

    // Act
    const union = unionBox(boxes);

    // Assert
    expect(union).toBeUndefined();
  });
});

describe('stillCrop', () => {
  it('centres the callouts when the window fits inside the still', () => {
    // Arrange
    const boxes = [{ x: 500, y: 300, width: 100, height: 60 }];

    // Act
    const crop = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    // 0.8 px per still px: the window is 487.5 × 325 still px round (550, 330).
    expect(crop).toEqual({ scale: 0.8, x: 550 - 487.5 / 2, y: 330 - 325 / 2 });
  });

  it('caps the scale at 0.8 however small the callouts are', () => {
    // Arrange
    const boxes = [{ x: 600, y: 400, width: 10, height: 10 }];

    // Act
    const { scale } = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(scale).toBe(0.8);
  });

  it('shrinks the scale until the callouts are as wide as the window', () => {
    // Arrange
    const boxes = [
      { x: 35, y: 236, width: 20, height: 20 },
      { x: 1000, y: 194, width: 20, height: 20 },
    ];

    // Act
    const { scale } = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(scale).toBe(390 / 985);
  });

  it('shrinks the scale until the callouts are as tall as the window', () => {
    // Arrange
    const boxes = [
      { x: 600, y: 100, width: 20, height: 20 },
      { x: 600, y: 500, width: 20, height: 20 },
    ];

    // Act
    const { scale } = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(scale).toBe(260 / 420);
  });

  it('clamps at the left edge', () => {
    // Arrange
    const boxes = [{ x: 4, y: 300, width: 20, height: 20 }];

    // Act
    const { x } = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(x).toBe(0);
  });

  it('clamps at the right edge', () => {
    // Arrange
    const boxes = [{ x: 1250, y: 300, width: 20, height: 20 }];

    // Act
    const { x } = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(x).toBe(1280 - 390 / 0.8);
  });

  it('clamps at the top edge', () => {
    // Arrange
    const boxes = [{ x: 600, y: 2, width: 20, height: 20 }];

    // Act
    const { y } = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(y).toBe(0);
  });

  it('clamps at the bottom edge', () => {
    // Arrange
    const boxes = [{ x: 600, y: 800, width: 20, height: 20 }];

    // Act
    const { y } = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(y).toBe(820 - 260 / 0.8);
  });

  it('pins the window to the top left when it is larger than the still', () => {
    // Arrange
    const boxes = [{ x: 0, y: 0, width: 1280, height: 820 }];
    const wide = { width: 1600, height: 1200 };

    // Act
    const crop = stillCrop(IMAGE, boxes, wide);

    // Assert
    expect(crop).toEqual({ scale: 0.8, x: 0, y: 0 });
  });

  it('crops round the whole still when there is no callout', () => {
    // Arrange
    const boxes: never[] = [];

    // Act
    const crop = stillCrop(IMAGE, boxes, PHONE);

    // Assert
    expect(crop).toEqual({ scale: 390 / 1280, x: 0, y: 0 });
  });
});
