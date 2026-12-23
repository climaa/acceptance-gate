/** A rectangle on a still, in the still's own pixels. */
export interface StillBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A width and a height, in whatever unit the caller names. */
export interface StillSize {
  width: number;
  height: number;
}

/**
 * Where a still is cut for a window: `scale` CSS px per still px, and the still
 * pixel the window's top-left corner shows.
 */
export interface StillCrop {
  scale: number;
  x: number;
  y: number;
}

/** No crop shows a still larger than this, so its text never grows past legible. */
const MAX_SCALE = 0.8;

/** The smallest box that holds every box given, or `undefined` for none. */
export function unionBox(boxes: readonly StillBox[]): StillBox | undefined {
  if (boxes.length === 0) return undefined;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** `start` kept inside `[0, extent - span]`, and 0 when the span is the wider. */
const clampStart = (start: number, span: number, extent: number) =>
  Math.max(0, Math.min(start, extent - span));

/**
 * The cut of a still a `frame`-sized window shows round its callouts: scaled by
 * `min(0.8, W / boxW, H / boxH)` against the callouts' union box, centred on it
 * and clamped to the image. With no callout the whole still is the box.
 */
export function stillCrop(
  image: StillSize,
  boxes: readonly StillBox[],
  frame: StillSize,
): StillCrop {
  const box = unionBox(boxes) ?? { x: 0, y: 0, ...image };
  const scale = Math.min(MAX_SCALE, frame.width / box.width, frame.height / box.height);
  const span = { width: frame.width / scale, height: frame.height / scale };
  return {
    scale,
    x: clampStart(box.x + (box.width - span.width) / 2, span.width, image.width),
    y: clampStart(box.y + (box.height - span.height) / 2, span.height, image.height),
  };
}
