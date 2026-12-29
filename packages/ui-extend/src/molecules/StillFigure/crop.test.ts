import { describe, expect, it } from 'vitest';

import { calloutAnchors, stillCrop, unionBox } from './crop';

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

describe('calloutAnchors', () => {
  it('gives each callout its marker, on the box corner, and the middle of its box', () => {
    // Arrange
    const boxes = [{ x: 35, y: 236, width: 572, height: 66 }];

    // Act
    const anchors = calloutAnchors(boxes);

    // Assert
    expect(anchors).toEqual([
      { x: 35, y: 236, width: 0, height: 0 },
      { x: 321, y: 269, width: 0, height: 0 },
    ]);
  });

  it("crops TourStep's console callouts at 0.8 with every marker inside the window", () => {
    // Arrange
    const boxes = [
      { x: 35, y: 236, width: 572, height: 66 },
      { x: 129, y: 194, width: 70, height: 230 },
      { x: 363, y: 194, width: 60, height: 230 },
    ];
    const window = { width: 326, height: 208 };

    // Act
    const crop = stillCrop(IMAGE, calloutAnchors(boxes), window, 17);

    // Assert
    // The anchors span (35, 194)–(393, 309), centred on (214, 251.5) in a
    // 407.5 × 260 window: callout 1's marker lands 19.8 px in, whole.
    expect(crop).toEqual({ scale: 0.8, x: 10.25, y: 121.5 });
  });
});

describe('stillCrop', () => {
  it('keeps the inset clear round the union when it sets the scale', () => {
    // Arrange
    const boxes = [
      { x: 100, y: 300, width: 0, height: 0 },
      { x: 1100, y: 300, width: 0, height: 0 },
    ];

    // Act
    const { scale } = stillCrop(IMAGE, boxes, PHONE, 20);

    // Assert
    expect(scale).toBe((390 - 40) / 1000);
  });

  it('caps the scale at 0.8 for a single point', () => {
    // Arrange
    const boxes = [{ x: 600, y: 400, width: 0, height: 0 }];

    // Act
    const { scale } = stillCrop(IMAGE, boxes, PHONE, 17);

    // Assert
    expect(scale).toBe(0.8);
  });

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
